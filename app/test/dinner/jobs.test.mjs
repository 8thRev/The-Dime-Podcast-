// The outbox: dedupe, replay, leases, missed ticks, retries, pause, mail modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reset, service, makeEvent, verifiedGuest, outbox, setNow, cron, admin, adminView, withTx, failSends, now } from './_helpers.mjs';

async function released(n = 4) {
  const { eventId } = await makeEvent();
  const refs = [];
  for (let i = 0; i < n; i++) refs.push((await verifiedGuest()).ref);
  setNow('2026-03-08T01:30:00Z');
  await cron();
  await admin('match.approve', { eventId });
  return { eventId, refs };
}
const offerMails = () => outbox.filter((m) => m.purpose === 'offer');

test('concurrent and repeated ticks send each message once', async () => {
  reset();
  const { eventId } = await released();
  setNow('2026-03-08T15:05:00Z');
  await Promise.all([cron(), cron(), cron()]);
  await cron();
  assert.equal(offerMails().length, 4);
  const view = await adminView(eventId);
  const keys = view.jobs.map((j) => j.dedupeKey);
  assert.equal(new Set(keys).size, keys.length, 'dedupe keys unique');
  const sent = view.jobs.find((j) => j.kind === 'offer.send' && j.status === 'sent');
  await assert.rejects(admin('job.retry', { eventId, jobId: sent.id }), { status: 409 }, 'a sent job cannot be replayed');
});

test('a missed release tick catches up; offers missed past the deadline are never sent', async () => {
  reset();
  await released();
  setNow('2026-03-08T17:00:00Z'); // two hours of missed ticks, still before the deadline
  await cron();
  assert.equal(offerMails().length, 4);
  assert.equal(outbox.filter((m) => /Still in/.test(m.subject)).length, 0, 'reminder not due yet');

  reset();
  const { eventId } = await released();
  setNow('2026-03-08T19:30:00Z'); // scheduler down until after the RSVP deadline
  await cron();
  assert.equal(offerMails().length, 0, 'no stale offers');
  assert.equal(outbox.filter((m) => /Still in/.test(m.subject)).length, 0, 'no late reminders');
  const view = await adminView(eventId);
  assert.equal(view.groups[0].status, 'awaiting-reservation');
  assert.ok(view.groups[0].members.every((m) => m.state === 'expired'));
  assert.ok(view.jobs.filter((j) => j.kind === 'offer.send').every((j) => j.status === 'skipped'));
});

test('a crashed runner holds its lease, then the job is picked up again', async () => {
  reset();
  await released(4);
  setNow('2026-03-08T15:05:00Z');
  await withTx(async (r) => {
    const { planEvent } = await import('../../lib/dinner/core.js');
    for (const e of await r.find('events', {})) await planEvent(r, e, now());
  });
  const claimed = await withTx((r) => r.claimJobs(now().toISOString(), 100, '2026-03-08T15:10:00.000Z'));
  assert.ok(claimed.length >= 4);
  await cron();
  assert.equal(offerMails().length, 0, 'leased jobs are not double-run');
  setNow('2026-03-08T15:11:00Z');
  await cron();
  assert.equal(offerMails().length, 4);
});

test('a failed send is retried with backoff, never marked sent, and alerts after the last attempt', async () => {
  reset();
  const { eventId } = await released(4);
  setNow('2026-03-08T15:05:00Z');
  failSends(1);
  await cron();
  let view = await adminView(eventId);
  const failed = view.jobs.find((j) => j.lastError);
  assert.equal(failed.status, 'pending');
  assert.equal(failed.attempts, 1);
  assert.equal(failed.runAt, '2026-03-08T15:10:00.000Z');
  assert.equal(offerMails().length, 3);
  setNow('2026-03-08T15:11:00Z');
  await cron();
  assert.equal(offerMails().length, 4);


  reset();
  const second = await released(4);
  setNow('2026-03-08T15:05:00Z');
  failSends(1000);
  for (let i = 0; i < 6; i++) {
    await cron();
    setNow(new Date(now().getTime() + 30 * 60 * 1000).toISOString());
  }
  view = await adminView(second.eventId);
  const offerJobs = view.jobs.filter((j) => j.kind === 'offer.send');
  assert.ok(offerJobs.every((j) => j.status === 'failed' && j.attempts === 5), JSON.stringify(offerJobs));
  assert.ok(view.alerts.some((a) => a.kind === 'job-failed'));
  assert.equal(offerMails().length, 0);
});

test('pause stops every send for the event; resume catches up', async () => {
  reset();
  const { eventId } = await released(4);
  await admin('event.pause', { eventId });
  setNow('2026-03-08T15:05:00Z');
  await cron();
  assert.equal(offerMails().length, 0);
  await admin('event.resume', { eventId });
  await cron();
  assert.equal(offerMails().length, 4);
});

test('mail modes: off stores a redacted copy and sends nothing; live outside production is preview', async () => {
  reset();
  const { eventId } = await released(4);
  process.env.DINNER_MAIL_MODE = 'off';
  outbox.length = 0;
  try {
    setNow('2026-03-08T15:05:00Z');
    await cron();
    assert.equal(outbox.length, 0);
    const job = (await adminView(eventId)).jobs.find((j) => j.kind === 'offer.send');
    assert.equal(job.status, 'skipped');
    assert.match(job.note, /mail mode off/);
    const stored = await withTx(async (r) => r.get('jobs', job.id));
    assert.match(stored.rendered.text, /\/dinner\/offer\/\[link\]/, 'no working token stored');
  } finally {
    process.env.DINNER_MAIL_MODE = 'preview';
  }
  process.env.DINNER_MAIL_MODE = 'live';
  try {
    reset();
    await makeEvent();
    await verifiedGuest();
    assert.ok(outbox.every((m) => m.to === 'preview@example.test'));
  } finally {
    process.env.DINNER_MAIL_MODE = 'preview';
  }
});

test('retention purge removes identifiable data and keeps aggregates', async () => {
  reset();
  const { eventId } = await makeEvent();
  const g = await verifiedGuest();
  await admin('data.purge', { eventId });
  const reveal = await admin('registration.reveal', { eventId, registrationId: (await adminView(eventId)).registrations[0].id });
  assert.equal(reveal.email, null);
  assert.equal(reveal.firstName, null);
  assert.equal((await service.getTokenView('manage', g.manageUrl.split('/').pop())).state, 'invalid');
  assert.equal((await service.getEventMetrics(eventId)).funnel.signups, 1);
  const view = await adminView(eventId);
  assert.ok(view.jobs.some((j) => j.kind === 'event.purge'), 'automatic 90 day purge is scheduled');
});
