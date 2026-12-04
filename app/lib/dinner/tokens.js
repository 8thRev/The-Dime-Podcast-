// lib/dinner/tokens.js
// Opaque link tokens. Only the SHA-256 hash is stored, so a database read
// cannot be turned into working links. Each token is bound to one purpose and
// one registration; a token presented for another purpose is simply unknown.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const PURPOSES = ['verify', 'manage', 'offer', 'plans', 'feedback'];

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

// 32 bytes base64url is exactly 43 characters. Rejecting anything else
// before a lookup keeps junk out of the query path.
export const looksLikeToken = (token) => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

export function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function tokenPath(purpose, token) {
  return `/dinner/${purpose}/${token}`;
}
