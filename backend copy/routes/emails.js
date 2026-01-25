import express from 'express';
import { fetchNewMessages, sendEmail } from '../services/gmailService.js';
import { processInboundEmail } from '../services/emailProcessor.js';
import { supabase } from '../server.js';

const router = express.Router();

/**
 * POST /api/emails/ingest
 * Manually trigger email ingestion from Gmail
 */
router.post('/ingest', async (req, res) => {
  try {
    const messages = await fetchNewMessages();
    res.json({ 
      success: true, 
      message: `Processed ${messages.length} new messages`,
      messages: messages.length
    });
  } catch (error) {
    console.error('Error ingesting emails:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * POST /api/emails/process
 * Process a single email (for webhook or manual processing)
 */
router.post('/process', async (req, res) => {
  try {
    const emailData = req.body;
    
    // Validate required fields
    if (!emailData.messageId || !emailData.fromEmail || !emailData.bodyText) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: messageId, fromEmail, bodyText'
      });
    }

    const result = await processInboundEmail(emailData);
    res.json({ success: true, result });
  } catch (error) {
    console.error('Error processing email:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * POST /api/emails/send
 * Send an outbound email
 */
router.post('/send', async (req, res) => {
  try {
    const { to, subject, body, threadId, conversationId } = req.body;

    if (!to || !subject || !body) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: to, subject, body'
      });
    }

    // Check if conversation should not respond
    if (conversationId) {
      const { data: conversation } = await supabase
        .from('conversations')
        .select('do_not_respond, status')
        .eq('id', conversationId)
        .single();

      if (conversation?.do_not_respond) {
        return res.status(403).json({
          success: false,
          error: 'Conversation marked as do-not-respond'
        });
      }

      if (conversation?.status === 'needs-human') {
        return res.status(403).json({
          success: false,
          error: 'Conversation requires human intervention'
        });
      }
    }

    const result = await sendEmail(to, subject, body, threadId);

    // Store sent message if conversationId provided
    if (conversationId) {
      const { data: conversation } = await supabase
        .from('conversations')
        .select('company_id, subject')
        .eq('id', conversationId)
        .single();

      if (conversation) {
        await supabase.from('messages').insert({
          conversation_id: conversationId,
          message_id: result.id,
          thread_id: threadId,
          from_email: process.env.GMAIL_USER_EMAIL,
          to_email: to,
          subject: subject,
          body_text: body,
          is_inbound: false,
          sent_at: new Date().toISOString()
        });
      }
    }

    res.json({ success: true, messageId: result.id });
  } catch (error) {
    console.error('Error sending email:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

export default router;
