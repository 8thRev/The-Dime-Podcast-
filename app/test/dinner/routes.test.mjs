// The real API route files: feature gate, honeypot, rate limit, cron auth,
// admin session and CSRF, and no PII in logs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { reset, service, makeEvent, guestBody, outbox, adminView, verifiedGuest } from './_helpers.mjs';
import { _resetRateLimits } from '../../lib/dinner/rateLimit.js';

// Resolve the app's '@/...' alias the way Next does, so the route files are
// imported unchanged.
const root = new URL('../../', import.meta.url).href;
register(
  'data:text/javascript,' +
    encodeURIComponent(
      `export async function resolve(s, c, next) {
        if (s.startsWith('@/')) { s = new URL(s.slice(2), ${JSON.stringify(root)}).href; if (!/\.[mc]?js$/.test(s)) s += '.js'; }
        return next(s, c);
      }`
    )
);
const route = async (p) => (await import(`../../src/pages/api/dinner/${p}.js`)).default;

function call(handler, { method = 'POST', body = {}, headers = {} } = {}) {
  return new Promise((resolve) => {
    const res = {
      headers: {},
      statusCode: 200,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b, headers: this.headers }); return this; },
    };
    handler({ method, body, headers, socket: { remoteAddress: '10.0.0.1' } }, res);
  });
}

test('feature gate: 404 when disabled, except withdraw and cancel', async () => {
  reset();
  _resetRateLimits();
  await makeEvent();
  const g = await verifiedGuest();
  process.env.DINNER_ENABLED = '';
  try {
    const signup = await call(await route('signup'), { body: guestBody() });
    assert.equal(signup.status, 404);
    assert.equal(signup.headers['cache-control'], 'private, no-store');
    const update = await call(await route('manage'), { body: { token: g.manageUrl.split('/').pop(), action: 'update' } });
    assert.equal(update.status, 404);
    const withdraw = await call(await route('manage'), { body: { token: g.manageUrl.split('/').pop(), action: 'withdraw' } });
    assert.equal(withdraw.status, 200);
    const cancel = await call(await route('cancel'), { body: { token: 'A'.repeat(43) } });
    assert.equal(cancel.body.error, 'This link is not valid.', 'reaches the handler, not the gate');
    const cron = await call(await route('cron'), { method: 'GET' });
    assert.equal(cron.status, 404);
  } finally {
    process.env.DINNER_ENABLED = '1';
  }
});

test('honeypot is a silent 200; rate limit answers 429; errors carry fields', async () => {
  reset();
  _resetRateLimits();
  const { eventId } = await makeEvent();
  const handler = await route('signup');
  const bot = await call(handler, { body: guestBody({ hp_leave_blank: 'spam' }) });
  assert.deepEqual(bot.body, { ok: true });
  assert.equal((await adminView(eventId)).registrations.length, 0);
  const bad = await call(handler, { body: guestBody({ email: 'nope' }) });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields.email);
  let last;
  for (let i = 0; i < 10; i++) last = await call(handler, { body: guestBody() });
  assert.equal(last.status, 429);
});

test('cron needs the bearer secret', async () => {
  reset();
  process.env.CRON_SECRET = 'test-cron-secret';
  const handler = await route('cron');
  assert.equal((await call(handler, { method: 'GET' })).status, 401);
  assert.equal((await call(handler, { method: 'GET', headers: { authorization: 'Bearer wrong' } })).status, 401);
  const ok = await call(handler, { method: 'GET', headers: { authorization: 'Bearer test-cron-secret' } });
  assert.equal(ok.status, 200);
  assert.equal(typeof ok.body.ran, 'number');
  assert.equal((await call(handler, { method: 'POST' })).status, 405);
});

test('admin: login cookie, CSRF on actions, reveal is audited without PII, logs stay clean', async () => {
  reset();
  _resetRateLimits();
  process.env.DINNER_ADMIN_PASSWORD = 'correct horse battery staple';
  process.env.DINNER_SESSION_SECRET = 'x'.repeat(48);
  const { eventId } = await makeEvent();
  await verifiedGuest({ email: 'private.person@example.test' });

  const logs = [];
  const orig = [console.log, console.error];
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => logs.push(a.join(' '));
  try {
    const login = await route('admin/login');
    assert.equal((await call(login, { body: { password: 'wrong' } })).status, 400);
    const ok = await call(login, { body: { password: 'correct horse battery staple' } });
    const cookie = ok.headers['set-cookie'];
    assert.match(cookie, /HttpOnly; SameSite=Strict; Max-Age=28800/);
    const req = { headers: { cookie: cookie.split(';')[0] } };
    const session = service.requireAdmin(req, {});
    assert.equal(session.ok, true);
    assert.equal(service.requireAdmin({ headers: { cookie: cookie.split(';')[0] + 'x' } }, {}).ok, false, 'tampered cookie');

    const action = await route('admin/action');
    const regId = (await adminView(eventId)).registrations[0].id;
    const noCsrf = await call(action, { headers: req.headers, body: { eventId, action: 'registration.reveal', registrationId: regId } });
    assert.equal(noCsrf.status, 400);
    const noSession = await call(action, { body: { csrf: session.csrf, eventId, action: 'registration.reveal', registrationId: regId } });
    assert.equal(noSession.status, 404);
    const reveal = await call(action, { headers: req.headers, body: { csrf: session.csrf, eventId, action: 'registration.reveal', registrationId: regId } });
    assert.equal(reveal.body.email, 'private.person@example.test');

    const { withTx } = await import('./_helpers.mjs');
    const auditRows = await withTx((r) => r.find('audit', { eventId }));
    assert.ok(auditRows.some((a) => a.action === 'registration.reveal' && a.ref === 'R-0001'));
    assert.ok(!JSON.stringify(auditRows).includes('private.person'));

    // An unexpected failure logs a class name only.
    await call(await route('rsvp'), { body: { token: 'A'.repeat(43), response: 'accept' } });
  } finally {
    [console.log, console.error] = orig;
  }
  assert.ok(!logs.join('\n').includes('@example.test'), logs.join('\n'));
  assert.ok(outbox.length > 0);
});
