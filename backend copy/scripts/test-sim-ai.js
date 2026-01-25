/**
 * Test script to verify Sim.ai agent connections
 * 
 * Usage: node scripts/test-sim-ai.js
 */

import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '..', '.env') });

const agents = [
  { name: 'Classification', key: 'SIM_AI_CLASSIFICATION_API_KEY', workflow: 'SIM_AI_CLASSIFICATION_WORKFLOW_ID' },
  { name: 'Research', key: 'SIM_AI_RESEARCH_API_KEY', workflow: 'SIM_AI_RESEARCH_WORKFLOW_ID' },
  { name: 'Certainty', key: 'SIM_AI_CERTAINTY_API_KEY', workflow: 'SIM_AI_CERTAINTY_WORKFLOW_ID' },
  { name: 'Response Determination', key: 'SIM_AI_RESPONSE_DETERMINATION_API_KEY', workflow: 'SIM_AI_RESPONSE_DETERMINATION_WORKFLOW_ID' },
  { name: 'Drafting', key: 'SIM_AI_DRAFTING_API_KEY', workflow: 'SIM_AI_DRAFTING_WORKFLOW_ID' },
  { name: 'Analytics', key: 'SIM_AI_ANALYTICS_API_KEY', workflow: 'SIM_AI_ANALYTICS_WORKFLOW_ID' }
];

async function testAgent(name, apiKey, workflowId) {
  if (!apiKey || !workflowId) {
    return { success: false, error: 'Missing credentials' };
  }

  try {
    const response = await fetch(`https://www.sim.ai/api/workflows/${workflowId}/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey
      },
      body: JSON.stringify({ 
        message: 'Test message to verify connection' 
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      return { 
        success: false, 
        error: `HTTP ${response.status}: ${errorText.substring(0, 100)}` 
      };
    }

    const data = await response.json();
    return { success: true, response: data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

console.log('🧪 Testing Sim.ai Agent Connections...\n');

let allPassed = true;

for (const agent of agents) {
  const apiKey = process.env[agent.key];
  const workflowId = process.env[agent.workflow];

  process.stdout.write(`Testing ${agent.name}... `);

  if (!apiKey || !workflowId) {
    console.log('❌ Missing credentials');
    allPassed = false;
    continue;
  }

  const result = await testAgent(agent.name, apiKey, workflowId);

  if (result.success) {
    console.log('✅ Connected');
  } else {
    console.log(`❌ Failed: ${result.error}`);
    allPassed = false;
  }
}

console.log('\n' + '━'.repeat(50) + '\n');

if (allPassed) {
  console.log('✅ All agents are properly configured and reachable!');
} else {
  console.log('❌ Some agents failed. Please check:');
  console.log('   1. API keys are correct');
  console.log('   2. Workflow IDs are correct');
  console.log('   3. Agents exist in your Sim.ai account');
  console.log('   4. You have network connectivity');
}
