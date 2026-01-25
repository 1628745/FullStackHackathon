/**
 * Helper script to get Gmail OAuth refresh token using localhost redirect
 * 
 * Usage:
 * 1. Add http://localhost:8080 to your OAuth client's authorized redirect URIs in Google Cloud Console
 * 2. Set CLIENT_ID and CLIENT_SECRET below
 * 3. Run: node scripts/get-refresh-token.js
 * 4. Visit the URL shown and authorize
 * 5. The script will automatically capture the code
 */

import { google } from 'googleapis';
import http from 'http';
import url from 'url';

// TODO: Replace these with your OAuth credentials from Google Cloud Console
const CLIENT_ID = '780383708160-b1kdeupevi1jsj4u06cicq3mdjna45dc.apps.googleusercontent.com';
const CLIENT_SECRET = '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';
const REDIRECT_URI = 'http://localhost:8080';

if (CLIENT_ID === 'YOUR_CLIENT_ID_HERE' || CLIENT_SECRET === 'YOUR_CLIENT_SECRET_HERE') {
  console.error('❌ Please set CLIENT_ID and CLIENT_SECRET in this file first!');
  console.error('   Get them from: https://console.cloud.google.com/apis/credentials');
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

const scopes = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly'
];

// Start HTTP server to catch the redirect
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/?code=')) {
    const queryParams = url.parse(req.url, true).query;
    const code = queryParams.code;

    if (code) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`
        <html>
          <body>
            <h1>✅ Authorization successful!</h1>
            <p>You can close this window. Check your terminal for the refresh token.</p>
          </body>
        </html>
      `);

      try {
        const { tokens } = await oauth2Client.getToken(code);
        
        console.log('\n✅ Success! Here are your tokens:\n');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('\n📋 Add these to your backend/.env file:\n');
        console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
        console.log(`GMAIL_USER_EMAIL=fullstacktest2@gmail.com`);
        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
        
        if (!tokens.refresh_token) {
          console.warn('⚠️  Warning: No refresh token received. You may need to:');
          console.warn('   1. Revoke access and try again');
          console.warn('   2. Make sure you selected "offline" access');
          console.warn('   3. Check that you used the correct OAuth client');
        }
        
        console.log('Full token object (for reference):');
        console.log(JSON.stringify(tokens, null, 2));
        
        server.close();
        process.exit(0);
      } catch (error) {
        console.error('\n❌ Error retrieving access token:', error.message);
        server.close();
        process.exit(1);
      }
    }
  } else if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`
      <html>
        <body>
          <h1>Waiting for authorization...</h1>
          <p>Please complete the authorization in the other window.</p>
        </body>
      </html>
    `);
  }
});

server.listen(8080, () => {
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent'
  });

  console.log('\n🔐 Gmail OAuth Setup\n');
  console.log('✅ Local server started on http://localhost:8080');
  console.log('\n1. Visit this URL to authorize:');
  console.log(`\n   ${authUrl}\n`);
  console.log('2. Sign in with your Google account (fullstacktest2@gmail.com)');
  console.log('3. Click "Allow" to grant permissions');
  console.log('4. You will be redirected back automatically\n');
  console.log('Waiting for authorization...\n');
});