import Imap from 'imap';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import { supabase } from '../server.js';
import { processInboundEmail } from './emailProcessor.js';

let transporter = null;

/**
 * Initialize email transporter for sending
 */
function getTransporter() {
  if (!transporter) {
    const email = process.env.GMAIL_USER_EMAIL;
    const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, ''); // Remove spaces from app password
    
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: email,
        pass: appPassword
      }
    });
  }
  return transporter;
}

/**
 * Connect to IMAP and fetch new messages
 */
export async function fetchNewMessages() {
  return new Promise((resolve, reject) => {
    const email = process.env.GMAIL_USER_EMAIL;
    const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, ''); // Remove spaces
    
    if (!email || !appPassword) {
      return reject(new Error('GMAIL_USER_EMAIL and GMAIL_APP_PASSWORD must be set'));
    }

    const imap = new Imap({
      user: email,
      password: appPassword,
      host: 'imap.gmail.com',
      port: 993,
      tls: true,
      tlsOptions: { rejectUnauthorized: false }
    });

    const processedMessages = [];

    imap.once('ready', () => {
      imap.openBox('INBOX', false, (err, box) => {
        if (err) {
          imap.end();
          return reject(err);
        }

        // Search for unread messages
        imap.search(['UNSEEN'], (err, results) => {
          if (err) {
            imap.end();
            return reject(err);
          }

          if (!results || results.length === 0) {
            imap.end();
            return resolve(processedMessages);
          }

          // Fetch messages
          const fetch = imap.fetch(results, { bodies: '' });
          let messageCount = 0;

          fetch.on('message', (msg, seqno) => {
            let emailData = null;

            msg.on('body', (stream, info) => {
              simpleParser(stream, async (err, parsed) => {
                if (err) {
                  console.error(`Error parsing message ${seqno}:`, err);
                  messageCount++;
                  if (messageCount === results.length) {
                    imap.end();
                    resolve(processedMessages);
                  }
                  return;
                }

                // Generate a unique message ID from headers
                const messageId = parsed.messageId || `imap-${seqno}-${Date.now()}`;
                const threadId = parsed.inReplyTo || parsed.references?.[0] || messageId;

                emailData = {
                  messageId: messageId,
                  threadId: threadId,
                  fromEmail: parsed.from?.text || parsed.from?.value?.[0]?.address || '',
                  toEmail: parsed.to?.text || parsed.to?.value?.[0]?.address || email,
                  subject: parsed.subject || '',
                  bodyText: parsed.text || parsed.textAsHtml || '',
                  bodyHtml: parsed.html || '',
                  sentAt: parsed.date || new Date()
                };

                // Check if message already exists
                const { data: existingMessage } = await supabase
                  .from('messages')
                  .select('id')
                  .eq('message_id', messageId)
                  .single();

                if (!existingMessage) {
                  try {
                    await processInboundEmail(emailData);
                    processedMessages.push(emailData);
                  } catch (error) {
                    console.error(`Error processing message ${messageId}:`, error);
                  }
                }

                messageCount++;
                if (messageCount === results.length) {
                  imap.end();
                  resolve(processedMessages);
                }
              });
            });

            msg.once('attributes', (attrs) => {
              // Mark as read (optional - remove if you want to keep unread)
              // imap.addFlags(attrs.uid, '\\Seen', () => {});
            });
          });

          fetch.once('error', (err) => {
            console.error('Fetch error:', err);
            imap.end();
            reject(err);
          });
        });
      });
    });

    imap.once('error', (err) => {
      console.error('IMAP error:', err);
      reject(err);
    });

    imap.connect();
  });
}

/**
 * Send email via SMTP
 */
export async function sendEmail(to, subject, body, threadId = null) {
  try {
    const mailOptions = {
      from: process.env.GMAIL_USER_EMAIL,
      to: to,
      subject: subject,
      text: body,
      html: body.replace(/\n/g, '<br>')
    };

    // Add thread headers if replying
    if (threadId) {
      mailOptions.inReplyTo = threadId;
      mailOptions.references = [threadId];
    }

    const info = await getTransporter().sendMail(mailOptions);
    
    return {
      id: info.messageId,
      threadId: threadId
    };
  } catch (error) {
    console.error('Error sending email:', error);
    throw error;
  }
}

/**
 * Setup Gmail watcher (polling for new messages)
 */
export function setupGmailWatcher() {
  console.log('✅ Gmail watcher started (checking every 1 minute)');
  
  // Poll every 1 minute for new messages
  setInterval(async () => {
    try {
      console.log('Checking for new Gmail messages...');
      await fetchNewMessages();
    } catch (error) {
      console.error('Error in Gmail watcher:', error.message || error);
    }
  }, 60 * 1000); // 1 minute

  // Also check immediately (but don't fail if it errors)
  fetchNewMessages().catch((error) => {
    console.error('Error in initial Gmail check:', error.message || error);
  });
}
