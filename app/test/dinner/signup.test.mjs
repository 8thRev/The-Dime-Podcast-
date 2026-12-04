// Signup vs verification vs RSVP are three separate steps (#119).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reset, service, makeEvent, guestBody, outbox, adminView, verifiedGuest, setNow } from './_helpers.mjs';

test('signup only registers interest; verify is not an RSVP', async () => {
  reset();
  const { eventId } = await makeEvent();
  assert.deepEqual(await service.signup(guestBody()), { ok: true });
  let view = await adminView(eventId);
  assert.equal(view.registrations[0].status, 'interested');
  assert.equal(view.registrations[0].verified, false);

  const mail = outbox.find((m) => m.purpose === 'verify');
  assert.equal(mail.subject, "[Preview R-0001] You're on the list");
  assert.equal(mail.to, 'preview@example.test', 'preview mode never mails the guest');
  assert.ok(mail.html.includes('<a href='), 'html twin rendered');

  const tv = await service.getTokenView('verify', mail.token);
  assert.equal(tv.state, 'ok');
  assert.equal(tv.alreadyVerified, false);
  const out = await service.verify({ token: mail.token });
  assert.match(out.manageUrl, /^https:\/\/dime\.test\/dinner\/manage\//);
  view = await adminView(eventId);
  assert.equal(view.registrations[0].status, 'verified');
  assert.equal(view.groups.length, 0, 'verifying creates no seat');

  // Replay of the same link: fine, but no second manage link.
  assert.deepEqual(await service.verify({ token: mail.token }), { ok: true, manageUrl: null });
  assert.equal((await service.getTokenView('verify', mail.token)).alreadyVerified, true);
  // A verify token is not an offer token.
  assert.deepEqual(await service.getTokenView('offer', mail.token), { state: 'invalid' });
  await assert.rejects(service.rsvp({ token: mail.token, response: 'accept' }), { status: 404 });
});

test('duplicate email gets the same answer and never overwrites preferences', async () => {
  reset();
  const { eventId } = await makeEvent();
  await service.signup(guestBody({ email: 'Dup@Example.test', budget: 'up-to-60' }));
  const again = await service.signup(guestBody({ email: ' dup@example.TEST ', budget: 'up-to-40', firstName: 'Mallory' }));
  assert.deepEqual(again, { ok: true });
  const view = await adminView(eventId);
  assert.equal(view.registrations.length, 1);
  const reveal = await service.getAdminEvent(eventId);
  assert.equal(reveal.registrations[0].ref, 'R-0001');
  const verifies = outbox.filter((m) => m.purpose === 'verify');
  assert.equal(verifies.length, 2, 'a second verify email is sent, nothing else changes');
  const tv = await service.getTokenView('verify', verifies[1].token);
  assert.equal(tv.state, 'ok');
  // Capped: no mail bombing an address through the form.
  for (let i = 0; i < 5; i++) await service.signup(guestBody({ email: 'dup@example.test' }));
  assert.ok(outbox.filter((m) => m.purpose === 'verify').length <= 4);
});

test('validation: required consents, offered choices, no contact details in the starter', async () => {
  reset();
  await makeEvent();
  await assert.rejects(service.signup(guestBody({ ageAttest: false, previewApproved: false })), (err) => {
    assert.equal(err.status, 400);
    assert.ok(err.fields.ageAttest && err.fields.previewApproved);
    return true;
  });
  await assert.rejects(service.signup(guestBody({ slotIds: ['nope'] })), { status: 400 });
  for (const starter of ['email me at a@b.co', 'find me at www.example.com', 'ping @dimeguest', 'call 303 555 0100']) {
    await assert.rejects(service.signup(guestBody({ starter })), (err) => !!err.fields?.starter);
  }
  await assert.rejects(service.signup(guestBody({ eventSlug: 'missing' })), { status: 404 });
});

test('registration closes at the cutoff in the event timezone', async () => {
  reset();
  await makeEvent();
  // 6pm MST on 2026-03-07 is 01:00Z on the 8th.
  setNow('2026-03-08T00:59:00Z');
  assert.deepEqual(await service.signup(guestBody()), { ok: true });
  setNow('2026-03-08T01:00:00Z');
  await assert.rejects(service.signup(guestBody()), { status: 409 });
});

test('edit and withdraw before matching, idempotently', async () => {
  reset();
  const { eventId } = await makeEvent();
  const g = await verifiedGuest();
  const token = g.manageUrl.split('/').pop();
  const view = await service.getTokenView('manage', token);
  assert.equal(view.canEdit, true);
  assert.equal(view.registration.firstName.startsWith('Guest'), true);
  const upd = await service.manage({ token, action: 'update', ...view.registration, budget: 'up-to-90' });
  assert.equal(upd.registration.budget, 'up-to-90');
  const w = await service.manage({ token, action: 'withdraw' });
  assert.equal((await service.getTokenView('manage', token)).withdrawn, true);
  assert.ok(w.ok);
  assert.equal((await adminView(eventId)).registrations[0].status, 'withdrawn');
  // idempotent
  assert.ok((await service.manage({ token, action: 'withdraw' })).ok);
});

test('bad and expired tokens never throw from getTokenView', async () => {
  reset();
  await makeEvent();
  assert.deepEqual(await service.getTokenView('manage', 'x'), { state: 'invalid' });
  assert.deepEqual(await service.getTokenView('manage', 'A'.repeat(43)), { state: 'invalid' });
  await service.signup(guestBody());
  const mail = outbox.find((m) => m.purpose === 'verify');
  setNow('2026-03-05T12:00:00Z'); // verify links last 48 hours
  const tv = await service.getTokenView('verify', mail.token);
  assert.equal(tv.state, 'expired');
  assert.equal(tv.eventName, 'Table for Six at Test Expo');
  await assert.rejects(service.verify({ token: mail.token }), { status: 410 });
});
