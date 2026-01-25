/**
 * Sim.ai Agent Service
 * Handles all interactions with Sim.ai agents
 */

const SIM_AI_BASE_URL = 'https://www.sim.ai/api/workflows';

/**
 * Generic function to call a Sim.ai agent with a custom key name
 */
async function callSimAiAgentWithKey(workflowId, apiKey, content, keyName = 'message') {
  try {
    console.log(`📡 Calling Sim.ai workflow: ${workflowId} with key: ${keyName}`);
    const url = `${SIM_AI_BASE_URL}/${workflowId}/execute`;
    
    const requestBody = { [keyName]: content };
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`❌ Sim.ai API error (${response.status}):`, errorText);
      throw new Error(`Sim.ai API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    console.log(`✅ Sim.ai raw response for ${workflowId}:`, JSON.stringify(data, null, 2));
    
    // Handle different response formats
    let result = data.response || data;
    
    // If result is a string, try to parse it as JSON
    if (typeof result === 'string') {
      try {
        result = JSON.parse(result);
      } catch (e) {
        // If it's not JSON, keep it as string
      }
    }
    
    return result;
  } catch (error) {
    console.error(`❌ Error calling Sim.ai agent ${workflowId}:`, error.message);
    throw error;
  }
}

/**
 * Generic function to call a Sim.ai agent (uses 'message' as default key)
 */
async function callSimAiAgent(workflowId, apiKey, message) {
  return callSimAiAgentWithKey(workflowId, apiKey, message, 'message');
}

/**
 * Classification Agent
 * Input: Latest message in the chain
 * Output: Category and company name
 */
export async function classifyMessage(latestMessage) {
  const workflowId = process.env.SIM_AI_CLASSIFICATION_WORKFLOW_ID;
  const apiKey = process.env.SIM_AI_CLASSIFICATION_API_KEY;

  if (!workflowId || !apiKey) {
    throw new Error('Classification agent not configured');
  }

  const message = `Classify this email message:\n\n${latestMessage}`;
  const response = await callSimAiAgent(workflowId, apiKey, message);
  
  // Parse response to extract category and company name
  // Adjust parsing based on actual Sim.ai response format
  return {
    category: extractCategory(response),
    companyName: extractCompanyName(response)
  };
}

/**
 * Research Agent
 * Input: Most recent message, message history, classification, company name, owner company info
 * Output: Research content
 */
export async function researchCompany(
  recentMessage,
  messageHistory,
  classification,
  companyName,
  ownerCompanyInfo
) {
  const workflowId = process.env.SIM_AI_RESEARCH_WORKFLOW_ID;
  const apiKey = process.env.SIM_AI_RESEARCH_API_KEY;

  if (!workflowId || !apiKey) {
    throw new Error('Research agent not configured');
  }

  // Prepare JSON input for the research agent
  const researchInput = {
    companyName: companyName || null,
    classification: classification || null,
    recentMessage: recentMessage || null,
    messageHistory: messageHistory || null,
    ownerCompanyInfo: ownerCompanyInfo || null
  };

  // Log the exact JSON being sent
  console.log('📤 Research Agent - Full JSON Input:');
  console.log(JSON.stringify(researchInput, null, 2));
  console.log('📤 Research Agent - Input Summary:');
  console.log('  - Company Name:', researchInput.companyName || 'MISSING');
  console.log('  - Classification:', researchInput.classification || 'MISSING');
  console.log('  - Recent Message:', researchInput.recentMessage ? `${researchInput.recentMessage.length} chars` : 'MISSING');
  console.log('  - Message History:', researchInput.messageHistory ? `${researchInput.messageHistory.length} chars` : 'MISSING');
  console.log('  - Owner Company Info:', researchInput.ownerCompanyInfo ? 'PRESENT' : 'MISSING');

  // Send as JSON string
  const message = JSON.stringify(researchInput);
  
  const response = await callSimAiAgent(workflowId, apiKey, message);
  
  // Extract the actual research content from the nested response structure
  let researchContent = response;
  if (response && response.output && response.output.content) {
    researchContent = response.output.content;
  } else if (response && typeof response === 'object' && response.content) {
    researchContent = response.content;
  }
  
  return { researchContent: researchContent };
}

/**
 * Certainty Detector
 * Input: Most recent message, message history, classification, owner company info, research
 * Output: Percentage (1-100) and reasoning
 */
export async function detectCertainty(
  recentMessage,
  messageHistory,
  classification,
  ownerCompanyInfo,
  research
) {
  const workflowId = process.env.SIM_AI_CERTAINTY_WORKFLOW_ID;
  const apiKey = process.env.SIM_AI_CERTAINTY_API_KEY;

  if (!workflowId || !apiKey) {
    throw new Error('Certainty detector not configured');
  }

  // Format ownerCompanyInfo properly
  const ownerInfoText = typeof ownerCompanyInfo === 'object' 
    ? JSON.stringify(ownerCompanyInfo, null, 2)
    : ownerCompanyInfo;

  // Extract research content if it's nested
  let researchText = research || '';
  if (typeof research === 'string') {
    try {
      const parsed = JSON.parse(research);
      researchText = parsed.researchContent || parsed.content || research;
    } catch (e) {
      // Keep as is if not JSON
    }
  } else if (research && typeof research === 'object') {
    researchText = research.researchContent || research.content || JSON.stringify(research);
  }

  // Combine all information into a single message
  const message = `Determine certainty level (1-100%) for responding to this email.

Recent message from client: ${recentMessage || 'No recent message provided'}

Message history: ${messageHistory || 'No message history available'}

Classification: ${classification || 'Not classified'}

Owner company information: ${ownerInfoText || 'No owner company info provided'}

Research findings: ${researchText || 'No research available'}

Based on all the above information, provide a certainty percentage (1-100) and reasoning for your assessment of whether the AI can respond appropriately to this email.`;

  console.log('📤 Certainty Detector - Full emailContext Being Sent:');
  console.log(message);
  console.log('📤 Certainty Detector - emailContext Length:', message.length, 'characters');
  
  // Call Sim.ai with emailContext as the parameter name instead of message
  const response = await callSimAiAgentWithKey(workflowId, apiKey, message, 'emailContext');
  
  // Extract from nested response if needed
  let certaintyData = response;
  if (response && response.output) {
    certaintyData = response.output;
  }
  
  return {
    percentage: extractPercentage(certaintyData),
    reasoning: extractReasoning(certaintyData)
  };
}

/**
 * Response Determination Agent
 * Input: Classification, most recent message, message history, research output
 * Output: Response type, key points, call to action
 */
export async function determineResponse(
  classification,
  recentMessage,
  messageHistory,
  research
) {
  const workflowId = process.env.SIM_AI_RESPONSE_DETERMINATION_WORKFLOW_ID;
  const apiKey = process.env.SIM_AI_RESPONSE_DETERMINATION_API_KEY;

  if (!workflowId || !apiKey) {
    throw new Error('Response determination agent not configured');
  }

  // Extract research content if it's nested
  let researchText = research || '';
  if (typeof research === 'string') {
    try {
      const parsed = JSON.parse(research);
      researchText = parsed.researchContent || parsed.content || research;
    } catch (e) {
      // Keep as is if not JSON
    }
  } else if (research && typeof research === 'object') {
    researchText = research.researchContent || research.content || JSON.stringify(research);
  }

  // Combine all information into a single message
  const message = `Determine the appropriate response type for this email.

Classification: ${classification || 'Not classified'}

Recent message from client: ${recentMessage || 'No recent message provided'}

Message history: ${messageHistory || 'No message history available'}

Research findings: ${researchText || 'No research available'}

Based on all the above information, determine the response type (answer_questions, persuade, book_demo, decline, or no_response), key points to include, and call to action (demo, follow_up, or none).`;

  console.log('📤 Response Determination Agent - Full Message Being Sent:');
  console.log(message);
  console.log('📤 Response Determination Agent - Message Length:', message.length, 'characters');

  const response = await callSimAiAgent(workflowId, apiKey, message);
  
  return {
    responseType: extractResponseType(response),
    keyPoints: extractKeyPoints(response),
    callToAction: extractCallToAction(response)
  };
}

/**
 * Response Drafting Agent
 * Input: Classification, most recent message, entire email chain, research, key points, response type, recipient email
 * Output: Drafted email
 */
export async function draftResponse(
  classification,
  recentMessage,
  emailChain,
  research,
  keyPoints,
  responseType,
  recipientEmail
) {
  const workflowId = process.env.SIM_AI_DRAFTING_WORKFLOW_ID;
  const apiKey = process.env.SIM_AI_DRAFTING_API_KEY;

  if (!workflowId || !apiKey) {
    throw new Error('Drafting agent not configured');
  }

  // Extract research content if it's nested
  let researchText = research || '';
  if (typeof research === 'string') {
    try {
      const parsed = JSON.parse(research);
      researchText = parsed.researchContent || parsed.content || research;
    } catch (e) {
      // Keep as is if not JSON
    }
  } else if (research && typeof research === 'object') {
    researchText = research.researchContent || research.content || JSON.stringify(research);
  }

  // Parse key points if it's a JSON string
  let keyPointsText = keyPoints || '';
  if (typeof keyPoints === 'string') {
    try {
      const parsed = JSON.parse(keyPoints);
      keyPointsText = Array.isArray(parsed) ? parsed.join('\n- ') : keyPoints;
    } catch (e) {
      keyPointsText = keyPoints;
    }
  } else if (Array.isArray(keyPoints)) {
    keyPointsText = keyPoints.join('\n- ');
  }

  // Combine all information into a single message
  const message = `Draft a professional email response.

Recipient email address: ${recipientEmail || 'NOT PROVIDED'}

Classification: ${classification || 'Not classified'}

Response type: ${responseType || 'answer_questions'}

Recent message from client: ${recentMessage || 'No recent message provided'}

Full email chain: ${emailChain || 'No email chain available'}

Research findings: ${researchText || 'No research available'}

Key points to include: ${keyPointsText || 'No specific key points provided'}

Instructions: Include proper greeting (Dear [...]) and closing (Sincerely/Regards, [...]). The recipient email address is ${recipientEmail} - use this when sending the email. Make the response professional and appropriate for the response type: ${responseType}.`;

  console.log('📤 Response Drafting Agent - Full Message Being Sent:');
  console.log(message);
  console.log('📤 Response Drafting Agent - Message Length:', message.length, 'characters');

  const response = await callSimAiAgent(workflowId, apiKey, message);
  return { draftContent: response };
}

/**
 * Analytics/Insight Agent
 * Input: All conversations, owner company information
 * Output: FAQ gaps, sentiment summary, common objections
 */
export async function generateAnalytics(conversations, ownerCompanyInfo) {
  const workflowId = process.env.SIM_AI_ANALYTICS_WORKFLOW_ID;
  const apiKey = process.env.SIM_AI_ANALYTICS_API_KEY;

  if (!workflowId || !apiKey) {
    throw new Error('Analytics agent not configured');
  }

  const message = `Analyze these sales conversations and generate insights:
  
Conversations: ${JSON.stringify(conversations, null, 2)}
Owner Company Info: ${ownerCompanyInfo}

Provide:
1. FAQ Gaps (questions repeatedly asked)
2. Sentiment Summary
3. Common Objections/Gaps`;

  const response = await callSimAiAgent(workflowId, apiKey, message);
  return parseAnalyticsResponse(response);
}

// Helper functions to parse agent responses
// These may need adjustment based on actual Sim.ai response formats

function extractCategory(response) {
  // If response is already an object with category, use it directly
  if (response && typeof response === 'object' && response.category) {
    return response.category;
  }
  
  // If response is a string, try to parse as JSON first
  if (typeof response === 'string') {
    try {
      const parsed = JSON.parse(response);
      if (parsed.category) return parsed.category;
    } catch (e) {
      // Not JSON, try text matching
    }
    const lower = response.toLowerCase();
    if (lower.includes('question')) return 'Question';
    if (lower.includes('book') || lower.includes('demo')) return 'BookDemo';
    if (lower.includes('not interested') || lower.includes('decline')) return 'NotInterested';
    if (lower.includes('convincing') || lower.includes('persuade')) return 'NeedsConvincing';
  }
  
  return 'Question'; // Default
}

function extractCompanyName(response) {
  // If response is already an object with companyName, use it directly
  if (response && typeof response === 'object') {
    if (response.companyName) return response.companyName;
    if (response.company) return response.company;
  }
  
  // If response is a string, try to parse as JSON first
  if (typeof response === 'string') {
    try {
      const parsed = JSON.parse(response);
      if (parsed.companyName) return parsed.companyName;
      if (parsed.company) return parsed.company;
    } catch (e) {
      // Not JSON, try text matching
      const match = response.match(/company[:\s]+([^\n,]+)/i);
      if (match) return match[1].trim();
    }
  }
  
  return null;
}

function extractPercentage(response) {
  // Check for nested structure first
  if (response && typeof response === 'object') {
    if (response.certaintyPercentage !== undefined) return response.certaintyPercentage;
    if (response.percentage !== undefined) return response.percentage;
    if (response.confidence !== undefined) return response.confidence;
  }
  
  if (typeof response === 'string') {
    const match = response.match(/(\d+)%/);
    if (match) return parseInt(match[1]);
    const numMatch = response.match(/(\d+)/);
    if (numMatch) return parseInt(numMatch[1]);
  }
  
  return 50; // Default
}

function extractReasoning(response) {
  // Check for nested structure first
  if (response && typeof response === 'object') {
    if (response.reasoning) return response.reasoning;
    if (response.reason) return response.reason;
  }
  
  if (typeof response === 'string') {
    return response;
  }
  
  return '';
}

function extractResponseType(response) {
  if (typeof response === 'string') {
    const lower = response.toLowerCase();
    if (lower.includes('answer')) return 'answer_questions';
    if (lower.includes('persuade')) return 'persuade';
    if (lower.includes('demo')) return 'book_demo';
    if (lower.includes('decline')) return 'decline';
    if (lower.includes('no response') || lower.includes('no-response')) return 'no_response';
  }
  return response.responseType || response.type || 'answer_questions';
}

function extractKeyPoints(response) {
  if (typeof response === 'string') {
    // Try to extract bullet points or key points
    const points = response.match(/[-•*]\s*(.+)/g);
    if (points) return points.map(p => p.replace(/[-•*]\s*/, ''));
  }
  return response.keyPoints || response.points || [];
}

function extractCallToAction(response) {
  if (typeof response === 'string') {
    const lower = response.toLowerCase();
    if (lower.includes('demo')) return 'demo';
    if (lower.includes('follow') || lower.includes('follow-up')) return 'follow_up';
  }
  return response.callToAction || response.cta || 'none';
}

function parseAnalyticsResponse(response) {
  // Parse analytics response into structured format
  // Adjust based on actual Sim.ai response format
  if (typeof response === 'string') {
    return {
      faqGaps: [],
      sentimentSummary: response,
      commonObjections: []
    };
  }
  return {
    faqGaps: response.faqGaps || response.faq_gaps || [],
    sentimentSummary: response.sentimentSummary || response.sentiment || '',
    commonObjections: response.commonObjections || response.objections || []
  };
}
