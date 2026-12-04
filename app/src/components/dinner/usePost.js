// src/components/dinner/usePost.js
// POST helper for the token pages. Every state change on those pages is a
// POST from a button, never a GET, so an email client's link scanner that
// fetches the URL cannot RSVP, cancel or withdraw on someone's behalf.

import { useState } from 'react';

export default function usePost(path) {
  const [state, setState] = useState({ status: 'idle', error: '', code: 0 });
  async function post(body) {
    setState({ status: 'sending', error: '', code: 0 });
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setState({ status: 'done', error: '', code: res.status });
        return { ok: true, data };
      }
      setState({ status: 'error', error: data.error || '', code: res.status });
      return { ok: false, code: res.status, data };
    } catch {
      setState({ status: 'error', error: '', code: 0 });
      return { ok: false, code: 0, data: {} };
    }
  }
  return [post, state];
}

/** Plain-language message for a failed POST, given the contract's status codes. */
export function failureText(code, serverMessage, supportEmail) {
  if (code === 410) return 'This link has expired. Use the link in your most recent email.';
  if (code === 429) return 'That was a lot of tries in a row. Give it a minute and try again.';
  if (code === 0) return `We could not reach the server. Check your connection and try again${supportEmail ? `, or email ${supportEmail}` : ''}.`;
  return serverMessage || `Something went wrong on our side. Try again${supportEmail ? `, or email ${supportEmail}` : ''}.`;
}
