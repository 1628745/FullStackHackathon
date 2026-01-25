import express from 'express';
import { supabase } from '../server.js';

const router = express.Router();

/**
 * GET /api/conversations
 * Get all conversations with optional filters
 */
router.get('/', async (req, res) => {
  try {
    const { status, limit = 50, offset = 0 } = req.query;

    let query = supabase
      .from('conversations')
      .select(`
        *,
        company:companies(*),
        messages(*),
        classifications(*),
        certainty_levels(*),
        response_determinations(*),
        drafted_responses(*)
      `)
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (status) {
      query = query.eq('status', status);
    }

    const { data, error } = await query;

    if (error) throw error;

    res.json({ success: true, conversations: data || [] });
  } catch (error) {
    console.error('Error fetching conversations:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * GET /api/conversations/:id
 * Get a single conversation with full details
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const { data: conversation, error } = await supabase
      .from('conversations')
      .select(`
        *,
        company:companies(*),
        messages(*),
        classifications(*),
        research_data(*),
        certainty_levels(*),
        response_determinations(*),
        drafted_responses(*),
        outcomes(*),
        agent_decisions(*)
      `)
      .eq('id', id)
      .single();

    if (error) throw error;

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    res.json({ success: true, conversation });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * PATCH /api/conversations/:id
 * Update conversation (e.g., change status, mark do-not-respond)
 */
router.patch('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    // Only allow specific fields to be updated
    const allowedFields = ['status', 'do_not_respond', 'subject'];
    const filteredUpdates = {};
    
    for (const field of allowedFields) {
      if (updates[field] !== undefined) {
        filteredUpdates[field] = updates[field];
      }
    }

    filteredUpdates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('conversations')
      .update(filteredUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    res.json({ success: true, conversation: data });
  } catch (error) {
    console.error('Error updating conversation:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

/**
 * POST /api/conversations/:id/outcome
 * Record an outcome for a conversation
 */
router.post('/:id/outcome', async (req, res) => {
  try {
    const { id } = req.params;
    const { outcomeType, reason, details } = req.body;

    if (!outcomeType || !['success', 'failure'].includes(outcomeType)) {
      return res.status(400).json({
        success: false,
        error: 'outcomeType must be "success" or "failure"'
      });
    }

    // Create outcome record
    const { data: outcome, error: outcomeError } = await supabase
      .from('outcomes')
      .insert({
        conversation_id: id,
        outcome_type: outcomeType,
        reason: reason,
        details: details || {}
      })
      .select()
      .single();

    if (outcomeError) throw outcomeError;

    // Update conversation status
    const newStatus = outcomeType === 'success' ? 'ended-success' : 'ended-failure';
    await supabase
      .from('conversations')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);

    res.json({ success: true, outcome });
  } catch (error) {
    console.error('Error recording outcome:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

export default router;
