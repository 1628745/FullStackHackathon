/**
 * Verify that all required environment variables are set
 * 
 * Usage: node scripts/verify-env.js
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env from backend directory
dotenv.config({ path: join(__dirname, '..', '.env') });

const required = {
  'Supabase': [
    'SUPABASE_URL',
    'SUPABASE_SERVICE_KEY'
  ],
  'Gmail (IMAP/SMTP)': [
    'GMAIL_USER_EMAIL',
    'GMAIL_APP_PASSWORD'
  ],
  'Sim.ai - Classification': [
    'SIM_AI_CLASSIFICATION_API_KEY',
    'SIM_AI_CLASSIFICATION_WORKFLOW_ID'
  ],
  'Sim.ai - Research': [
    'SIM_AI_RESEARCH_API_KEY',
    'SIM_AI_RESEARCH_WORKFLOW_ID'
  ],
  'Sim.ai - Certainty': [
    'SIM_AI_CERTAINTY_API_KEY',
    'SIM_AI_CERTAINTY_WORKFLOW_ID'
  ],
  'Sim.ai - Response Determination': [
    'SIM_AI_RESPONSE_DETERMINATION_API_KEY',
    'SIM_AI_RESPONSE_DETERMINATION_WORKFLOW_ID'
  ],
  'Sim.ai - Drafting': [
    'SIM_AI_DRAFTING_API_KEY',
    'SIM_AI_DRAFTING_WORKFLOW_ID'
  ],
  'Sim.ai - Analytics': [
    'SIM_AI_ANALYTICS_API_KEY',
    'SIM_AI_ANALYTICS_WORKFLOW_ID'
  ],
  'Company Info': [
    'OWNER_COMPANY_NAME',
    'OWNER_COMPANY_FAQS',
    'OWNER_COMPANY_GENERAL_INFO'
  ]
};

console.log('🔍 Checking environment variables...\n');

let allGood = true;
let totalMissing = 0;

for (const [category, vars] of Object.entries(required)) {
  const missing = vars.filter(key => !process.env[key] || process.env[key].trim() === '');
  
  if (missing.length > 0) {
    allGood = false;
    totalMissing += missing.length;
    console.log(`❌ ${category}:`);
    missing.forEach(key => {
      const value = process.env[key];
      if (!value) {
        console.log(`   - ${key} (not set)`);
      } else {
        console.log(`   - ${key} (empty or whitespace)`);
      }
    });
    console.log();
  } else {
    console.log(`✅ ${category}: All set`);
  }
}

console.log('\n' + '━'.repeat(50) + '\n');

if (allGood) {
  console.log('✅ All required environment variables are set!');
  console.log('\nYou can now start the backend server with: npm run dev');
} else {
  console.log(`❌ Found ${totalMissing} missing environment variable(s)`);
  console.log('\n📖 See SETUP_GUIDE.md for instructions on how to set these up.');
  console.log('   Make sure you have a backend/.env file with all the values.');
  process.exit(1);
}
