const axios = require('axios');
const env = require('../config/env');

/**
 * =====================================
 * 📧 EMAIL SERVICE
 * =====================================
 * Sends email through the HTTPS API of Brevo. Free hosting plans block
 * SMTP, an HTTPS request works everywhere.
 *
 * Without BREVO_API_KEY the link is printed to the console, so local
 * development and the tests need no email account. In production that would
 * put a working login link into the server log, so there it is an error.
 */
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const SENDER_NAME = 'Saimify';
const TIMEOUT_MS = 8000;

const sendEmail = async ({ to, subject, html, devLabel, link }) => {
   if (!env.BREVO_API_KEY) {
      if (env.NODE_ENV === 'production') {
         throw new Error('BREVO_API_KEY is not set');
      }

      console.log(`📧 [DEV] ${devLabel} for ${to}: ${link}`);
      return;
   }

   try {
      await axios.post(
         BREVO_URL,
         {
            sender: { name: SENDER_NAME, email: env.EMAIL_FROM },
            to: [{ email: to }],
            subject,
            htmlContent: html
         },
         {
            headers: { 'api-key': env.BREVO_API_KEY },
            timeout: TIMEOUT_MS
         }
      );
   } catch (err) {
      // The axios error holds the request with the API key in it, and the
      // caller writes the error to the log.
      const reason = err.response?.data?.message || err.message;
      throw new Error(`Brevo did not accept the email: ${reason}`);
   }
};

// The address is written out and not hidden behind a word: Brevo sends every
// <a href> through its own tracking address, which looks like a trick in an
// email about a password. Mail programs make the text clickable anyway.
const sendPasswordResetEmail = (toEmail, resetUrl) => sendEmail({
   to: toEmail,
   subject: 'Reset your Saimify password',
   devLabel: 'Password reset link',
   link: resetUrl,
   html: `
      <p>You requested a password reset.</p>
      <p>Open this link to choose a new one. It expires in 15 minutes.</p>
      <p>${resetUrl}</p>
      <p>If you didn't request this, you can safely ignore this email.</p>
   `
});

const sendVerificationEmail = (toEmail, verifyUrl) => sendEmail({
   to: toEmail,
   subject: 'Verify your Saimify email',
   devLabel: 'Email verification link',
   link: verifyUrl,
   html: `
      <p>Welcome to Saimify! Please verify your email address to activate your account.</p>
      <p>Open this link to verify it. It expires in 24 hours.</p>
      <p>${verifyUrl}</p>
      <p>If you didn't create this account, you can safely ignore this email.</p>
   `
});

module.exports = { sendPasswordResetEmail, sendVerificationEmail };
