// lib/dinner/mailer.js
// Delivery for dinner jobs, through lib/sendMail.js. DINNER_MAIL_MODE:
//   off      default. Rendered and stored on the job, nothing sent.
//   preview  everything goes to DINNER_PREVIEW_TO, never to a guest.
//   live     real recipients, and only when VERCEL_ENV is production. Live
//            anywhere else falls back to preview (or off without a preview
//            address), so a preview deployment can never mail a guest.

import { sendMail } from '../sendMail.js';

let transport = sendMail;

/** Tests only. fn(message, label) => { ok, configured }. null restores. */
export function _setTransport(fn) {
  transport = fn || sendMail;
}

export function mailMode() {
  const mode = String(process.env.DINNER_MAIL_MODE || 'off').toLowerCase();
  const preview = process.env.DINNER_PREVIEW_TO ? 'preview' : 'off';
  if (mode === 'live') return process.env.VERCEL_ENV === 'production' ? 'live' : preview;
  if (mode === 'preview') return preview;
  return 'off';
}

export const fromAddress = () => process.env.DINNER_FROM_ADDRESS || process.env.EMAIL_FROM || 'The Dime <info@dimepodcast.com>';
export const supportEmail = () => process.env.DINNER_SUPPORT_EMAIL || 'info@dimepodcast.com';

/**
 * @returns {Promise<{status: 'sent'|'skipped'|'failed', delivery: string, error?: string}>}
 */
export async function deliver({ to, subject, text, html, ref }) {
  const mode = mailMode();
  if (mode === 'off') return { status: 'skipped', delivery: 'off' };
  const recipient = mode === 'live' ? to : process.env.DINNER_PREVIEW_TO;
  const result = await transport(
    {
      from: fromAddress(),
      to: recipient,
      replyTo: supportEmail(),
      // The preview subject names the registration ref, never the address.
      subject: mode === 'live' ? subject : `[Preview ${ref || 'admin'}] ${subject}`,
      text,
      html,
    },
    'dinner'
  );
  if (result.ok) return { status: 'sent', delivery: mode };
  return { status: 'failed', delivery: mode, error: result.configured ? `send failed (${result.via || 'mail'})` : 'mail transport not configured' };
}
