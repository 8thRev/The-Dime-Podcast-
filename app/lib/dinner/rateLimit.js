// lib/dinner/rateLimit.js
// Fixed-window limit per client IP, in process memory. On Vercel each warm
// lambda keeps its own counts, so this slows a single abuser down rather
// than enforcing a global cap. Acceptable for a pilot of a few dozen people;
// the MCP route's Upstash limiter is the upgrade path if it is ever needed.

const G = (globalThis.__dinnerRate ??= new Map());

// Same rule as api/mcp.js: only trust forwarding headers Vercel sets itself.
export function clientIp(req) {
  if (process.env.VERCEL) {
    const first = (h) => String(req.headers[h] || '').split(',')[0].trim();
    const ip = first('x-vercel-forwarded-for') || first('x-real-ip');
    if (ip) return ip;
  }
  return req.socket?.remoteAddress || 'unknown';
}

/** True when over the limit. */
export function overLimit(bucket, key, limit, windowMs, nowMs = Date.now()) {
  const k = `${bucket}:${key}`;
  const cur = G.get(k);
  if (!cur || cur.reset <= nowMs) {
    G.set(k, { count: 1, reset: nowMs + windowMs });
    if (G.size > 5000) for (const [kk, v] of G) if (v.reset <= nowMs) G.delete(kk);
    return false;
  }
  cur.count++;
  return cur.count > limit;
}

export function _resetRateLimits() {
  G.clear();
}
