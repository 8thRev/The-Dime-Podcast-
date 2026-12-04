// lib/dinner/purge.js
// Retention (#119): identifiable data is deleted 90 days after the event,
// or on request. What stays is non-identifying: segment, choices, states and
// survey choices, so aggregate metrics survive. Free text goes, because a
// sentence can identify someone. Separately consented opt-ins (dinner.optins)
// are kept on purpose; they are their own consent record.

import { audit } from './core.js';

const PII_FIELDS = { firstName: null, email: null, starter: null, unmatchedReason: null };

export async function purgeRegistration(r, reg, now) {
  await r.update('registrations', reg.id, { ...PII_FIELDS, emailNorm: `purged:${reg.id}`, purgedAt: now.toISOString() });
  await r.remove('tokens', { registrationId: reg.id });
  for (const f of await r.find('feedback', { registrationId: reg.id })) {
    const { improve, notAttendedReason, ...answers } = f.answers || {};
    void improve;
    void notAttendedReason;
    await r.update('feedback', f.id, { answers, purgedAt: now.toISOString() });
  }
  for (const j of await r.find('jobs', { eventId: reg.eventId })) {
    if (j.registrationId === reg.id && j.rendered) await r.update('jobs', j.id, { rendered: null });
  }
}

export async function purgeEvent(r, event, now) {
  const regs = await r.find('registrations', { eventId: event.id });
  for (const reg of regs) if (!reg.purgedAt) await purgeRegistration(r, reg, now);
  await r.remove('tokens', { eventId: event.id });
  for (const j of await r.find('jobs', { eventId: event.id })) {
    if (j.rendered || j.payload) await r.update('jobs', j.id, { rendered: null, payload: null });
  }
  await r.update('events', event.id, { purgedAt: now.toISOString() });
  await audit(r, event.id, 'data.purge', { registrations: regs.length }, now);
  return { registrations: regs.length };
}
