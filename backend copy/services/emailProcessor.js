import { supabase } from '../server.js';
import {
  classifyMessage,
  researchCompany,
  detectCertainty,
  determineResponse,
  draftResponse
} from './simAiService.js';
import { sendEmail } from './gmailService.js';

/**
 * Process an inbound email through the full agent pipeline
 */
export async function processInboundEmail(emailData) {
  try {
    // 1. Find or create company
    console.log('📥 Looking up company for email:', emailData.fromEmail);
    const company = await findOrCreateCompany(emailData.fromEmail);
    console.log('✅ Company found/created:', { id: company.id, name: company.name, domain: company.email_domain });

    // 2. Find or create conversation
    console.log('📥 Looking up conversation for thread:', emailData.threadId);
    let conversation = await findOrCreateConversation(
      company.id,
      emailData.threadId,
      emailData.subject
    );
    console.log('✅ Conversation found/created:', { id: conversation.id, status: conversation.status });

    // 3. Store the message
    const { data: message, error: messageError } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversation.id,
        message_id: emailData.messageId,
        thread_id: emailData.threadId,
        from_email: emailData.fromEmail,
        to_email: emailData.toEmail,
        subject: emailData.subject,
        body_text: emailData.bodyText,
        body_html: emailData.bodyHtml,
        is_inbound: true,
        sent_at: emailData.sentAt
      })
      .select()
      .single();

    if (messageError) {
      throw new Error(`Failed to store message: ${messageError.message}`);
    }

    // 4. Check if conversation should not respond
    if (conversation.do_not_respond) {
      console.log(`Conversation ${conversation.id} marked as do-not-respond`);
      return { conversationId: conversation.id, action: 'no_response' };
    }

    // 5. Check if conversation needs human
    if (conversation.status === 'needs-human') {
      console.log(`Conversation ${conversation.id} needs human intervention`);
      return { conversationId: conversation.id, action: 'needs_human' };
    }

    // 6. CLASSIFICATION AGENT - Always runs first
    console.log('🤖 Calling Classification Agent...');
    const classification = await classifyMessage(emailData.bodyText);
    console.log('✅ Classification result:', JSON.stringify(classification, null, 2));
    
    const { data: classificationData, error: classificationError } = await supabase.from('classifications').insert({
      message_id: message.id,
      conversation_id: conversation.id,
      category: classification.category,
      company_name: classification.companyName
    }).select();
    
    if (classificationError) {
      console.error('❌ Error storing classification:', classificationError);
    } else {
      console.log('✅ Classification stored in Supabase:', classificationData);
    }

    await supabase.from('agent_decisions').insert({
      conversation_id: conversation.id,
      message_id: message.id,
      agent_type: 'classification',
      input_data: { message: emailData.bodyText },
      output_data: classification
    });

    // Update company name if found
    if (classification.companyName && !company.name) {
      await supabase
        .from('companies')
        .update({ name: classification.companyName })
        .eq('id', company.id);
    }

    // 7. Get message history for context
    const messageHistory = await getMessageHistory(conversation.id);
    console.log('📋 Message History Retrieved:', messageHistory ? `${messageHistory.length} characters` : 'EMPTY');

    // 8. RESEARCH AGENT - Run for Question or NeedsConvincing
    let research = null;
    if (classification.category === 'Question' || classification.category === 'NeedsConvincing') {
      console.log('🤖 Calling Research Agent...');
      const ownerCompanyInfo = getOwnerCompanyInfo();
      const companyNameForResearch = classification.companyName || company.name || 'Unknown';
      
      console.log('📋 Data being prepared for Research Agent:');
      console.log('  - Company Name:', companyNameForResearch);
      console.log('  - Classification:', classification.category);
      console.log('  - Recent Message Length:', emailData.bodyText?.length || 0);
      console.log('  - Message History Length:', messageHistory?.length || 0);
      console.log('  - Owner Company Info:', JSON.stringify(ownerCompanyInfo, null, 2));
      
      research = await researchCompany(
        emailData.bodyText || '',
        messageHistory || '',
        classification.category || '',
        companyNameForResearch,
        ownerCompanyInfo
      );

      console.log('✅ Research result:', research);
      await supabase.from('research_data').insert({
        conversation_id: conversation.id,
        research_content: research
      });

      await supabase.from('agent_decisions').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        agent_type: 'research',
        input_data: {
          message: emailData.bodyText,
          classification: classification.category,
          companyName: classification.companyName
        },
        output_data: research
      });
    }

    // 9. CERTAINTY DETECTOR - Run if AI needs to respond
    let certainty = null;
    if (classification.category === 'Question' || classification.category === 'NeedsConvincing') {
      console.log('🤖 Calling Certainty Detector...');
      const ownerCompanyInfo = getOwnerCompanyInfo();
      
      // Pass research content properly
      const researchContent = research?.researchContent || research;
      certainty = await detectCertainty(
        emailData.bodyText || '',
        messageHistory || '',
        classification.category || '',
        ownerCompanyInfo,
        researchContent || ''
      );

      console.log('✅ Certainty result:', certainty);
      await supabase.from('certainty_levels').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        percentage: certainty.percentage,
        reasoning: certainty.reasoning
      });

      await supabase.from('agent_decisions').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        agent_type: 'certainty',
        input_data: {
          message: emailData.bodyText,
          classification: classification.category,
          research: research
        },
        output_data: certainty
      });

      // If certainty is too low (below 30%), mark as needs-human
      if (certainty.percentage < 30) {
        await supabase
          .from('conversations')
          .update({ status: 'needs-human' })
          .eq('id', conversation.id);
        
        return { conversationId: conversation.id, action: 'needs_human', certainty: certainty.percentage };
      }
    }

    // 10. RESPONSE DETERMINATION AGENT
    let responseDetermination = null;
    if (classification.category === 'Question' || classification.category === 'NeedsConvincing') {
      console.log('🤖 Calling Response Determination Agent...');
      // Pass research content properly
      const researchContent = research?.researchContent || research;
      responseDetermination = await determineResponse(
        classification.category || '',
        emailData.bodyText || '',
        messageHistory || '',
        researchContent || ''
      );

      console.log('✅ Response Determination result:', responseDetermination);
      await supabase.from('response_determinations').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        response_type: responseDetermination.responseType,
        key_points: responseDetermination.keyPoints,
        call_to_action: responseDetermination.callToAction
      });

      await supabase.from('agent_decisions').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        agent_type: 'response_determination',
        input_data: {
          classification: classification.category,
          message: emailData.bodyText,
          research: research
        },
        output_data: responseDetermination
      });

      // If response type is no_response, update conversation
      if (responseDetermination.responseType === 'no_response') {
        await supabase
          .from('conversations')
          .update({ do_not_respond: true })
          .eq('id', conversation.id);
        
        return { conversationId: conversation.id, action: 'no_response' };
      }
    }

    // 11. RESPONSE DRAFTING AGENT - Only if we should respond
    if (responseDetermination && responseDetermination.responseType !== 'no_response') {
      console.log('🤖 Calling Response Drafting Agent...');
      const emailChain = await getEmailChain(conversation.id);
      
      // Pass research content properly
      const researchContent = research?.researchContent || research;
      const researchText = typeof researchContent === 'string' 
        ? researchContent 
        : JSON.stringify(researchContent || '');
      
      const draft = await draftResponse(
        classification.category || '',
        emailData.bodyText || '',
        emailChain || '',
        researchText,
        JSON.stringify(responseDetermination.keyPoints || []),
        responseDetermination.responseType || 'answer_questions',
        emailData.fromEmail  // Pass the recipient email (the person who sent the original email)
      );

      console.log('✅ Draft result:', draft);
      await supabase.from('drafted_responses').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        draft_content: draft.draftContent,
        sent: false
      });

      await supabase.from('agent_decisions').insert({
        conversation_id: conversation.id,
        message_id: message.id,
        agent_type: 'drafting',
        input_data: {
          classification: classification.category,
          message: emailData.bodyText,
          research: research,
          keyPoints: responseDetermination.keyPoints,
          responseType: responseDetermination.responseType
        },
        output_data: draft
      });

      // Note: Sim.ai agent sends the email automatically when the draft is generated
      // The draft is stored in the database and the frontend will update on reload
      // If Sim.ai doesn't send automatically, you can uncomment the code below to send manually
      
      // Optional: Manual send if Sim.ai doesn't handle it automatically
      // try {
      //   await sendEmail(
      //     emailData.fromEmail,
      //     `Re: ${emailData.subject}`,
      //     draft.draftContent,
      //     emailData.threadId
      //   );
      //   await supabase
      //     .from('drafted_responses')
      //     .update({ sent: true, sent_at: new Date().toISOString() })
      //     .eq('conversation_id', conversation.id)
      //     .eq('message_id', message.id);
      // } catch (sendError) {
      //   console.error('Error sending email:', sendError);
      // }
    }

    return {
      conversationId: conversation.id,
      action: 'processed',
      classification: classification.category,
      certainty: certainty?.percentage
    };
  } catch (error) {
    console.error('❌ Error processing inbound email:', error);
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
    throw error;
  }
}

// Helper functions

async function findOrCreateCompany(email) {
  const domain = email.split('@')[1];
  
  // Try to find by domain
  let { data: company } = await supabase
    .from('companies')
    .select('*')
    .eq('email_domain', domain)
    .single();

  if (!company) {
    // Create new company
    const { data: newCompany, error } = await supabase
      .from('companies')
      .insert({
        email_domain: domain,
        name: domain.split('.')[0] // Default name from domain
      })
      .select()
      .single();

    if (error) throw error;
    company = newCompany;
  }

  return company;
}

async function findOrCreateConversation(companyId, threadId, subject) {
  // Try to find existing conversation by thread
  if (threadId) {
    const { data: existingMessage } = await supabase
      .from('messages')
      .select('conversation_id')
      .eq('thread_id', threadId)
      .single();

    if (existingMessage) {
      const { data: conversation } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', existingMessage.conversation_id)
        .single();
      
      if (conversation) return conversation;
    }
  }

  // Create new conversation
  const { data: conversation, error } = await supabase
    .from('conversations')
    .insert({
      company_id: companyId,
      subject: subject,
      status: 'ongoing'
    })
    .select()
    .single();

  if (error) throw error;
  return conversation;
}

async function getMessageHistory(conversationId) {
  console.log('📥 Fetching message history from Supabase for conversation:', conversationId);
  const { data: messages, error: messagesError } = await supabase
    .from('messages')
    .select('body_text, sent_at, is_inbound')
    .eq('conversation_id', conversationId)
    .order('sent_at', { ascending: true });

  if (messagesError) {
    console.error('❌ Error fetching message history:', messagesError);
    return '';
  }

  if (!messages || messages.length === 0) {
    console.log('⚠️  No messages found in history for conversation:', conversationId);
    return '';
  }

  console.log(`✅ Retrieved ${messages.length} message(s) from Supabase`);
  const history = messages
    .map(m => `${m.is_inbound ? 'From client' : 'To client'}: ${m.body_text || '(no body text)'}`)
    .join('\n\n');
  
  console.log('📋 Message History Content:', history.substring(0, 200) + (history.length > 200 ? '...' : ''));
  return history;
}

async function getEmailChain(conversationId) {
  const { data: messages } = await supabase
    .from('messages')
    .select('from_email, to_email, subject, body_text, sent_at, is_inbound')
    .eq('conversation_id', conversationId)
    .order('sent_at', { ascending: true });

  if (!messages) return '';

  return messages
    .map(m => {
      const header = m.is_inbound 
        ? `From: ${m.from_email}\nTo: ${m.to_email}\nSubject: ${m.subject}`
        : `From: ${m.from_email}\nTo: ${m.to_email}\nSubject: ${m.subject}`;
      return `${header}\n\n${m.body_text}`;
    })
    .join('\n\n---\n\n');
}

function getOwnerCompanyInfo() {
  const info = {
    name: process.env.OWNER_COMPANY_NAME || '',
    faqs: process.env.OWNER_COMPANY_FAQS || '',
    generalInfo: process.env.OWNER_COMPANY_GENERAL_INFO || ''
  };
  
  console.log('📋 Owner Company Info Retrieved:');
  console.log('  - Name:', info.name || 'MISSING');
  console.log('  - FAQs Length:', info.faqs?.length || 0);
  console.log('  - General Info Length:', info.generalInfo?.length || 0);
  
  return info;
}
