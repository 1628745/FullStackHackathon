import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import emailRoutes from './routes/emails.js';
import conversationsRoutes from './routes/conversations.js';
import analyticsRoutes from './routes/analytics.js';
import { setupGmailWatcher } from './services/gmailService.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize Supabase client
export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Routes
app.use('/api/emails', emailRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/analytics', analyticsRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  
  // Setup Gmail watcher if configured
  if (process.env.GMAIL_USER_EMAIL && process.env.GMAIL_APP_PASSWORD) {
    setupGmailWatcher();
  } else {
    console.warn('⚠️  Gmail not configured. Set GMAIL_USER_EMAIL and GMAIL_APP_PASSWORD in .env');
  }
});
