import express from 'express';
import { supabase } from '../server.js';
import { generateAnalytics } from '../services/simAiService.js';

const router = express.Router();

/**
 * GET /api/analytics/summary
 * Get analytics summary (without AI agent)
 */
router.get('/summary', async (req, res) => {
  try {
    // Get all conversations with their data
    const { data: conversations } = await supabase
      .from('conversations')
      .select(`
        *,
        company:companies(*),
        messages(*),
        classifications(*),
        outcomes(*)
      `);

    // Calculate statistics
    const totalConversations = conversations?.length || 0;
    const ongoing = conversations?.filter(c => c.status === 'ongoing').length || 0;
    const endedSuccess = conversations?.filter(c => c.status === 'ended-success').length || 0;
    const endedFailure = conversations?.filter(c => c.status === 'ended-failure').length || 0;
    const needsHuman = conversations?.filter(c => c.status === 'needs-human').length || 0;

    // Classification breakdown
    const classifications = {};
    conversations?.forEach(conv => {
      conv.classifications?.forEach(cls => {
        classifications[cls.category] = (classifications[cls.category] || 0) + 1;
      });
    });

    // Total responses sent
    const { count: totalResponses } = await supabase
      .from('drafted_responses')
      .select('*', { count: 'exact', head: true })
      .eq('sent', true);

    // Failure reasons
    const failureReasons = {};
    conversations?.forEach(conv => {
      conv.outcomes?.forEach(outcome => {
        if (outcome.outcome_type === 'failure' && outcome.reason) {
          failureReasons[outcome.reason] = (failureReasons[outcome.reason] || 0) + 1;
        }
      });
    });

    res.json({
      success: true,
      analytics: {
        totalConversations,
        ongoing,
        endedSuccess,
        endedFailure,
        needsHuman,
        totalResponses: totalResponses || 0,
        classifications,
        failureReasons
      }
    });
  } catch (error) {
    console.error('Error generating analytics summary:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * GET /api/analytics/insights
 * Get AI-generated insights using the Analytics agent
 */
router.get('/insights', async (req, res) => {
  try {
    // Get all conversations with full data
    const { data: conversations } = await supabase
      .from('conversations')
      .select(`
        *,
        company:companies(*),
        messages(*),
        classifications(*),
        outcomes(*),
        response_determinations(*)
      `);

    // Get owner company info
    const ownerCompanyInfo = {
      name: process.env.OWNER_COMPANY_NAME || '',
      faqs: process.env.OWNER_COMPANY_FAQS || '',
      generalInfo: process.env.OWNER_COMPANY_GENERAL_INFO || ''
    };

    // Generate insights using AI agent
    const insights = await generateAnalytics(conversations || [], ownerCompanyInfo);

    res.json({
      success: true,
      insights
    });
  } catch (error) {
    console.error('Error generating AI insights:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * GET /api/analytics/repeated-questions
 * Get questions that have been asked repeatedly
 */
router.get('/repeated-questions', async (req, res) => {
  try {
    // Get all messages classified as questions
    const { data: classifications } = await supabase
      .from('classifications')
      .select(`
        *,
        message:messages(body_text, conversation_id)
      `)
      .eq('category', 'Question');

    // Simple analysis - in production, you'd want more sophisticated NLP
    const questionTexts = {};
    classifications?.forEach(cls => {
      const text = cls.message?.body_text || '';
      // Extract question sentences (simple heuristic)
      const questions = text.match(/[^.!?]*\?/g) || [];
      questions.forEach(q => {
        const normalized = q.trim().toLowerCase();
        if (normalized.length > 10) { // Filter out very short questions
          questionTexts[normalized] = (questionTexts[normalized] || 0) + 1;
        }
      });
    });

    // Sort by frequency
    const repeated = Object.entries(questionTexts)
      .filter(([_, count]) => count > 1)
      .sort(([_, a], [__, b]) => b - a)
      .map(([question, count]) => ({ question, count }));

    res.json({
      success: true,
      repeatedQuestions: repeated
    });
  } catch (error) {
    console.error('Error finding repeated questions:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * GET /api/analytics/unanswered-questions
 * Get questions the AI couldn't answer (low certainty)
 */
router.get('/unanswered-questions', async (req, res) => {
  try {
    const { data: certaintyLevels } = await supabase
      .from('certainty_levels')
      .select(`
        *,
        message:messages(body_text, conversation_id),
        conversation:conversations(status)
      `)
      .lt('percentage', 50)
      .order('percentage', { ascending: true });

    const unanswered = (certaintyLevels || []).map(cl => ({
      message: cl.message?.body_text,
      certainty: cl.percentage,
      reasoning: cl.reasoning,
      conversationId: cl.message?.conversation_id
    }));

    res.json({
      success: true,
      unansweredQuestions: unanswered
    });
  } catch (error) {
    console.error('Error finding unanswered questions:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

export default router;
