// lib/dinner/adminSession.js
// Single-operator admin auth for the pilot. The cookie is a signed payload
// (expiry plus a random nonce), httpOnly and SameSite=Strict, valid 8 hours.
// The CSRF token is derived from the nonce, so it needs no storage and dies
// with the session. Nothing here works until both env vars are set.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from './tokens.js';

export const COOKIE = 'dinner_admin';
const TTL_SECONDS = 8 * 3600;

function secret() {
  const s = process.env.DINNER_SESSION_SECRET || '';
  // A short secret is a guessable one; refuse rather than run weakly.
  return s.length >= 32 ? s : null;
}

const sign = (key, value) => createHmac('sha256', key).update(value).digest('base64url');

export function adminConfigured() {
  return !!(secret() && process.env.DINNER_ADMIN_PASSWORD);
}

export function checkPassword(password) {
  const expected = process.env.DINNER_ADMIN_PASSWORD;
  if (!expected || typeof password !== 'string') return false;
  // Compare digests so the comparison is constant time whatever the lengths.
  const h = (x) => createHash('sha256').update(x).digest('hex');
  return safeEqual(h(password), h(expected));
}

function cookieAttrs(maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export function issueSession(res, nowMs = Date.now()) {
  const key = secret();
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(nowMs / 1000) + TTL_SECONDS, n: randomBytes(16).toString('base64url') })).toString('base64url');
  res.setHeader('Set-Cookie', `${COOKIE}=${payload}.${sign(key, payload)}; ${cookieAttrs(TTL_SECONDS)}`);
}

export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieAttrs(0)}`);
}

function readCookie(req) {
  const raw = req.headers?.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return null;
}

/** { ok: true, csrf } for a valid session, else { ok: false }. */
export function readSession(req, nowMs = Date.now()) {
  const key = secret();
  if (!key || !process.env.DINNER_ADMIN_PASSWORD) return { ok: false };
  const value = readCookie(req);
  if (!value) return { ok: false };
  const [payload, sig] = value.split('.');
  if (!payload || !sig || !safeEqual(sig, sign(key, payload))) return { ok: false };
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { ok: false };
  }
  if (!data || typeof data.exp !== 'number' || data.exp * 1000 <= nowMs) return { ok: false };
  return { ok: true, csrf: sign(key, `csrf.${data.n}`) };
}

export function checkCsrf(session, token) {
  return !!(session.ok && typeof token === 'string' && safeEqual(token, session.csrf));
}
