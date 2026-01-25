import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import emailRoutes from './routes/emails.js';
import conversationsRoutes from './routes/conversations.js';
import analyticsRoutes from './routes/analytics.js';
import { setupGmailWatcher } from './services/gmailService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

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

// Serve frontend static files in production
if (process.env.NODE_ENV === 'production') {
  const frontendBuildPath = join(__dirname, '..', 'frontend', 'dist');
  
  // Serve static files
  app.use(express.static(frontendBuildPath));
  
  // Serve index.html for all non-API routes (SPA routing)
  app.get('*', (req, res, next) => {
    // Don't serve frontend for API routes
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'Not found' });
    }
    
    // Serve index.html for SPA routing
    const indexPath = join(frontendBuildPath, 'index.html');
    res.sendFile(indexPath, (err) => {
      if (err) {
        console.error('Error serving index.html:', err);
        res.status(500).send('Error loading application');
      }
    });
  });
}

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  
  // Setup Gmail watcher if configured
  if (process.env.GMAIL_USER_EMAIL && process.env.GMAIL_APP_PASSWORD) {
    setupGmailWatcher();
  } else {
    console.warn('⚠️  Gmail not configured. Set GMAIL_USER_EMAIL and GMAIL_APP_PASSWORD in .env');
  }
});
