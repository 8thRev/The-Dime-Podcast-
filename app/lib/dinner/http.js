// lib/dinner/http.js
// One wrapper for every /api/dinner route: private caching headers, method
// check, the feature gate, a per-IP rate limit, the honeypot, and error
// mapping. Logs carry the route and an error class only, never a body,
// token, email or driver message.

import { DinnerError } from './errors.js';
import { isDinnerEnabled } from './service.js';
import { clientIp, overLimit } from './rateLimit.js';
import { isHoneypotFilled } from '../formSpam.js';

export function privateHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

/**
 * opts: { name, method, rate: [limit, windowMs], allowWhenDisabled(body),
 *         honeypot }
 */
export function dinnerRoute(opts, fn) {
  const method = opts.method || 'POST';
  return async function handler(req, res) {
    privateHeaders(res);
    if (req.method !== method) {
      res.setHeader('Allow', method);
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!isDinnerEnabled() && !(opts.allowWhenDisabled && opts.allowWhenDisabled(body))) {
      return res.status(404).json({ error: 'Not found' });
    }
    if (opts.rate && overLimit(opts.name, clientIp(req), opts.rate[0], opts.rate[1])) {
      res.setHeader('Retry-After', String(Math.ceil(opts.rate[1] / 1000)));
      return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    }
    // 200 so a naive bot believes it worked; see lib/formSpam.js.
    if (opts.honeypot && isHoneypotFilled(body)) return res.status(200).json({ ok: true });
    try {
      const out = await fn(body, req, res);
      return res.status(200).json(out);
    } catch (err) {
      if (err instanceof DinnerError) {
        const payload = { error: err.message };
        if (err.fields) payload.fields = Object.fromEntries(Object.entries(err.fields).filter(([, v]) => v));
        return res.status(err.status).json(payload);
      }
      console.error(`[dinner:${opts.name}] failed:`, err?.code || err?.name || 'error');
      return res.status(500).json({ error: 'Something went wrong on our side. Try again in a minute.' });
    }
  };
}
