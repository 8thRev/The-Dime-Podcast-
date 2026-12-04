// lib/dinner/service.js
// The server-side surface of Table for Six. Pages import the functions named
// in docs/table-for-six.md; API routes import the rest. Everything returns
// plain JSON (ISO date strings). Guest mutations throw DinnerError with the
// status the contract promises; getTokenView never throws for a bad token.

import { withTx } from './store/index.js';
import { now as clockNow } from './clock.js';
import { conflict, gone, notFound, badRequest } from './errors.js';
import { validateSignup, validatePrefs, validateSurvey } from './validate.js';
import { previewGuests } from './preview.js';
import { ACTIVE_STATES, SEATED_STATES } from './states.js';
import { CONSENT_VERSION, CONSENTS } from './options.js';
import { addDays, maxIso, ms } from './time.js';
import { mapUrl, runJobsNow, runScheduler } from './jobs.js';
import { readSession, checkCsrf, checkPassword, issueSession, clearSession, adminConfigured } from './adminSession.js';
import { listAdminEvents, getAdminEvent, getEventMetrics, runAdminAction, ADMIN_ACTIONS } from './admin.js';
import { supportEmail } from './mailer.js';
import {
  ensureJob,
  lookupToken,
  mintToken,
  newId,
  prefsOf,
  publicEvent,
  raiseAlert,
  refOf,
  setMember,
  setReg,
  startsAtOf,
  tokenUrl,
  waitlistFill,
  devLogLink,
  countMembers,
} from './core.js';

export { listAdminEvents, getAdminEvent, getEventMetrics, ADMIN_ACTIONS };

export function isDinnerEnabled() {
  return ['1', 'true', 'yes'].includes(String(process.env.DINNER_ENABLED || '').toLowerCase());
}

// ---------------------------------------------------------------- public

export async function listPublicEvents() {
  return withTx(async (r) => {
    const events = await r.find('events', { status: ['open', 'closed', 'matching', 'offered', 'reserved', 'completed'] });
    return events.sort((a, b) => ((a.dinnerDate || '') < (b.dinnerDate || '') ? 1 : -1)).map(publicEvent);
  });
}

export async function getPublicEvent(slug) {
  if (typeof slug !== 'string') return null;
  return withTx(async (r) => {
    const [e] = await r.find('events', { slug });
    if (!e || e.status === 'draft') return null;
    return publicEvent(e);
  });
}

// ---------------------------------------------------------------- token views

async function memberContext(r, tok) {
  const m = tok.membershipId ? await r.get('memberships', tok.membershipId) : null;
  const group = m ? await r.get('groups', m.groupId) : null;
  const venue = group ? await r.get('venues', group.venueId) : null;
  return { m, group, venue };
}

const OFFER_STATUS = { offered: 'offered', accepted: 'accepted', confirmed: 'accepted', declined: 'declined', expired: 'expired', withdrawn: 'withdrawn', canceled: 'withdrawn' };

async function offerView(r, event, reg, m, group, venue, now) {
  const members = (await r.find('memberships', { groupId: group.id })).filter((x) => ACTIVE_STATES.includes(x.state) || x.id === m.id);
  const regs = await r.find('registrations', { id: members.map((x) => x.registrationId) });
  let status = OFFER_STATUS[m.state];
  // The expiry job may not have run yet; never show a dead offer as open.
  if (status === 'offered' && ms(m.offerExpiresAt) <= now.getTime()) status = 'expired';
  if (group.status === 'canceled' && ACTIVE_STATES.includes(m.state)) status = 'withdrawn';
  return {
    status,
    rsvpDeadline: m.offerExpiresAt,
    guestCount: members.filter((x) => ACTIVE_STATES.includes(x.state)).length,
    guests: previewGuests(regs, reg.id, group.seed || group.id),
    venue: { name: venue.name, address: venue.address, menuUrl: venue.menuUrl, cuisine: venue.cuisine, mapUrl: mapUrl(venue) },
    startsAt: startsAtOf(event, group),
    estimatedCost: { low: venue.costLow, high: venue.costHigh },
    reservation: group.status === 'reserved' ? 'reserved' : 'pending',
    compositionMayChange: true,
    material: { changed: !!m.material, summary: m.material?.summary || null },
  };
}

async function plansView(r, event, m, group, venue, now) {
  let status;
  if (m.state === 'confirmed') status = group.status === 'canceled' ? 'event-canceled' : 'confirmed';
  else if (m.state === 'canceled') status = m.cancelReason === 'event' ? 'event-canceled' : 'canceled';
  else return null;
  const startsAt = startsAtOf(event, group);
  const members = await r.find('memberships', { groupId: group.id });
  return {
    status,
    venue: { name: venue.name, address: venue.address, menuUrl: venue.menuUrl, mapUrl: mapUrl(venue) },
    startsAt,
    reservationAlias: group.alias || '',
    tableNote: group.tableNote || null,
    arrival: event.arrival || '',
    guestCount: countMembers(members).confirmed,
    canCancel: status === 'confirmed' && now.getTime() < ms(startsAt),
  };
}

export async function getTokenView(purpose, token) {
  try {
    return await withTx(async (r) => {
      const now = clockNow();
      const found = await lookupToken(r, purpose, token, now);
      if (found.state === 'invalid') return { state: 'invalid' };
      if (found.state === 'expired') return { state: 'expired', eventName: found.event.name, supportEmail: supportEmail() };
      const { tok, reg, event } = found;
      const base = { state: 'ok', purpose, event: publicEvent(event) };
      const expired = { state: 'expired', eventName: event.name, supportEmail: supportEmail() };

      if (purpose === 'verify') return { ...base, alreadyVerified: reg.status !== 'interested' };
      if (purpose === 'manage') {
        return {
          ...base,
          registration: prefsOf(reg),
          canEdit: event.status === 'open' && ['interested', 'verified'].includes(reg.status),
          withdrawn: reg.status === 'withdrawn',
        };
      }
      const { m, group, venue } = await memberContext(r, tok);
      if (!m || !group || !venue) return { state: 'invalid' };
      if (purpose === 'offer') return { ...base, offer: await offerView(r, event, reg, m, group, venue, now) };
      if (purpose === 'plans') {
        // A plans link from before a material change is out of date: the
        // guest has a fresh offer email to answer instead.
        const plans = await plansView(r, event, m, group, venue, now);
        return plans ? { ...base, plans } : expired;
      }
      if (purpose === 'feedback') {
        const [fb] = await r.find('feedback', { registrationId: reg.id });
        return { ...base, feedback: { submitted: !!fb, answers: fb ? fb.answers : null, editableUntil: tok.expiresAt } };
      }
      return { state: 'invalid' };
    });
  } catch (err) {
    console.error('[dinner] token view failed:', err?.code || err?.name || 'error');
    return { state: 'invalid' };
  }
}

// ---------------------------------------------------------------- guest actions

/** Resolve a token for a POST: 404 unknown, 410 expired. Locks the event. */
async function tokenFor(r, purpose, token, now) {
  const found = await lookupToken(r, purpose, token, now);
  if (found.state === 'invalid') throw notFound('This link is not valid.');
  if (found.state === 'expired') throw gone();
  await r.lockEvent(found.event.id);
  // Re-read under the lock so capacity checks see committed state.
  return { ...found, reg: await r.get('registrations', found.reg.id), event: await r.get('events', found.event.id) };
}

export async function signup(body) {
  const now = clockNow();
  const slug = typeof body.eventSlug === 'string' ? body.eventSlug : '';
  const jobIds = await withTx(async (r) => {
    const [event] = await r.find('events', { slug });
    if (!event || event.status === 'draft') throw notFound('No such dinner.');
    if (event.status !== 'open' || ms(event.schedule.registrationClosesAt) <= now.getTime()) throw conflict('Registration for this dinner is closed.');
    const v = validateSignup(body, event);
    await r.lockEvent(event.id);

    const [existing] = await r.find('registrations', { eventId: event.id, emailNorm: v.emailNorm });
    const jobs = [];
    if (existing) {
      // Same answer either way (no enumeration). Never overwrite the stored
      // preferences from an unauthenticated form: someone else could be
      // typing this address. Re-send the right link instead, a few times max.
      const sends = existing.resends || 0;
      if (sends >= 3) return [];
      await r.update('registrations', existing.id, { resends: sends + 1 });
      if (existing.status === 'interested') {
        jobs.push(await ensureJob(r, { eventId: event.id, kind: 'verify', dedupeKey: `evt:${event.id}:reg:${existing.id}:verify:${sends + 2}`, runAt: now.toISOString(), registrationId: existing.id, reschedule: false, now }));
      } else if (!['withdrawn', 'canceled'].includes(existing.status)) {
        jobs.push(await ensureJob(r, { eventId: event.id, kind: 'manage.link', dedupeKey: `evt:${event.id}:reg:${existing.id}:manage.link:${sends + 1}`, runAt: now.toISOString(), registrationId: existing.id, reschedule: false, now }));
      } else if (existing.status === 'withdrawn') {
        // Withdrawn and back again: rejoin with the new answers, unverified.
        const { email, emailNorm, ...prefs } = v;
        void emailNorm;
        await r.update('registrations', existing.id, { ...prefs, email, status: 'interested', verifiedAt: null, withdrawnAt: null, consents: consentRecord(now) });
        jobs.push(await ensureJob(r, { eventId: event.id, kind: 'verify', dedupeKey: `evt:${event.id}:reg:${existing.id}:verify:${sends + 2}`, runAt: now.toISOString(), registrationId: existing.id, reschedule: false, now }));
      }
      return jobs.map((j) => j.id);
    }

    const seq = Math.max(0, ...(await r.find('registrations', { eventId: event.id })).map((x) => x.seq)) + 1;
    const reg = await r.insert('registrations', {
      id: newId(),
      eventId: event.id,
      seq,
      ...v,
      status: 'interested',
      verifiedAt: null,
      isOrganizer: false,
      attended: 'unknown',
      consents: consentRecord(now),
      resends: 0,
      createdAt: now.toISOString(),
    });
    const job = await ensureJob(r, { eventId: event.id, kind: 'verify', dedupeKey: `evt:${event.id}:reg:${reg.id}:verify:1`, runAt: now.toISOString(), registrationId: reg.id, reschedule: false, now });
    return [job.id];
  });
  // The "You're on the list" email goes now, not at the next tick. A failure
  // here is retried by the cron, and the response is the same either way.
  try {
    await runJobsNow(jobIds, now);
  } catch (err) {
    console.error('[dinner] signup email deferred:', err?.code || err?.name || 'error');
  }
  return { ok: true };
}

function consentRecord(now) {
  return { ageAttest: true, previewApproved: true, transactionalDinnerEmails: true, at: now.toISOString(), source: 'dinner-signup', version: CONSENT_VERSION };
}

export async function verify(body) {
  const now = clockNow();
  return withTx(async (r) => {
    const { tok, reg, event } = await tokenFor(r, 'verify', body.token, now);
    // Replay of a used link: still fine, but no second manage link.
    if (tok.consumedAt || reg.status !== 'interested') return { ok: true, manageUrl: null };
    if (event.status !== 'open') throw conflict('Registration closed before this email was confirmed.');
    await setReg(r, reg, 'verified', { verifiedAt: now.toISOString() });
    await r.update('tokens', tok.id, { consumedAt: now.toISOString() });
    const lastStart = maxIso(...(event.slots || []).map((s) => s.startsAt));
    const manage = await mintToken(r, { purpose: 'manage', registrationId: reg.id, eventId: event.id, expiresAt: addDays(lastStart, 1), now });
    devLogLink('manage', manage);
    return { ok: true, manageUrl: tokenUrl('manage', manage) };
  });
}

export async function manage(body) {
  const now = clockNow();
  return withTx(async (r) => {
    const { reg, event } = await tokenFor(r, 'manage', body.token, now);
    if (body.action === 'withdraw') {
      if (reg.status === 'withdrawn') return { ok: true, registration: prefsOf(reg) };
      const live = (await r.find('memberships', { registrationId: reg.id, active: true }))[0];
      if (live && SEATED_STATES.includes(live.state)) {
        throw conflict("You've already said yes to a table. Use the cancel link in your dinner email so we can tell the restaurant.");
      }
      if (live) await setMember(r, live, 'withdrawn', { withdrawnAt: now.toISOString() });
      const next = await setReg(r, reg, 'withdrawn', { withdrawnAt: now.toISOString() });
      if (live) {
        const group = await r.get('groups', live.groupId);
        if (group) await waitlistFill(r, event, group, now);
      }
      return { ok: true, registration: prefsOf(next) };
    }
    if (body.action === 'update') {
      if (!(event.status === 'open' && ['interested', 'verified'].includes(reg.status))) {
        throw conflict('Preferences are locked once matching starts.');
      }
      const errors = {};
      const prefs = validatePrefs(body, event, errors);
      if (Object.keys(errors).length) throw badRequest('Some fields need fixing.', errors);
      const next = await r.update('registrations', reg.id, prefs);
      return { ok: true, registration: prefsOf(next) };
    }
    throw badRequest('Unknown action.');
  });
}

export async function rsvp(body) {
  const now = clockNow();
  if (!['accept', 'decline'].includes(body.response)) throw badRequest('Answer accept or decline.');
  return withTx(async (r) => {
    const { tok, reg, event } = await tokenFor(r, 'offer', body.token, now);
    const m = tok.membershipId && (await r.get('memberships', tok.membershipId));
    const group = m && (await r.get('groups', m.groupId));
    const venue = group && (await r.get('venues', group.venueId));
    if (!m || !group || !venue) throw notFound('This link is not valid.');
    if (group.status === 'canceled' || event.status === 'canceled') throw conflict('This dinner was canceled.');
    const view = async () => ({ ok: true, offer: await offerView(r, event, await r.get('registrations', reg.id), await r.get('memberships', m.id), await r.get('groups', group.id), venue, now) });

    if (body.response === 'accept') {
      if (SEATED_STATES.includes(m.state)) return view();
      if (m.state !== 'offered') throw conflict(`This offer is ${OFFER_STATUS[m.state]}.`);
      if (ms(m.offerExpiresAt) <= now.getTime()) throw conflict('The RSVP deadline has passed.');
      const seated = (await r.find('memberships', { groupId: group.id })).filter((x) => x.id !== m.id && SEATED_STATES.includes(x.state)).length;
      if (seated >= group.capacity) throw conflict('Sorry, the table filled up before you answered.');
      const to = group.status === 'reserved' ? 'confirmed' : 'accepted';
      await setMember(r, m, to, { acceptedAt: now.toISOString(), material: m.material ? { ...m.material, acknowledgedAt: now.toISOString() } : null, ...(to === 'confirmed' ? { confirmedAt: now.toISOString() } : {}) });
      await setReg(r, reg, to);
      if (to === 'confirmed') {
        await raiseAlert(r, event, `headcount:${group.id}:${seated + 1}`, 'Headcount changed on a booked table', `${group.alias || 'A booked table'} now has ${seated + 1} confirmed. Update the restaurant if needed.`, now);
      }
      return view();
    }

    if (m.state === 'declined') return view();
    if (!['offered', 'accepted'].includes(m.state)) throw conflict(m.state === 'confirmed' ? 'Your table is booked. Use the cancel link in your confirmation email.' : `This offer is ${OFFER_STATUS[m.state]}.`);
    await setMember(r, m, 'declined', { declinedAt: now.toISOString() });
    await setReg(r, reg, 'declined');
    await waitlistFill(r, event, group, now);
    return view();
  });
}

export async function cancelPlans(body) {
  const now = clockNow();
  return withTx(async (r) => {
    const { tok, reg, event } = await tokenFor(r, 'plans', body.token, now);
    const m = tok.membershipId && (await r.get('memberships', tok.membershipId));
    const group = m && (await r.get('groups', m.groupId));
    const venue = group && (await r.get('venues', group.venueId));
    if (!m || !group || !venue) throw notFound('This link is not valid.');
    if (m.state === 'canceled') return { ok: true, plans: await plansView(r, event, m, group, venue, now) };
    if (m.state !== 'confirmed') throw conflict('There is no booked seat on this link to cancel.');
    if (now.getTime() >= ms(startsAtOf(event, group))) throw conflict('Dinner has started. Email us if something is wrong.');
    const next = await setMember(r, m, 'canceled', { cancelReason: 'guest', canceledAt: now.toISOString() });
    await setReg(r, reg, 'canceled');
    const left = countMembers(await r.find('memberships', { groupId: group.id })).confirmed;
    await raiseAlert(r, event, `headcount:${group.id}:${left}`, 'A guest canceled', `${group.alias || 'A booked table'} is now ${left} confirmed. Update the restaurant. A compatible waitlisted guest is offered the seat if there is time. No replacement is promised.`, now);
    await waitlistFill(r, event, group, now);
    return { ok: true, plans: await plansView(r, event, next, group, venue, now) };
  });
}

export async function submitFeedback(body) {
  const now = clockNow();
  const answers = validateSurvey(body);
  return withTx(async (r) => {
    const { tok, reg, event } = await tokenFor(r, 'feedback', body.token, now);
    const [existing] = await r.find('feedback', { registrationId: reg.id });
    if (existing) {
      await r.update('feedback', existing.id, { answers, updatedAt: now.toISOString() });
    } else {
      await r.insert('feedback', { id: newId(), eventId: event.id, registrationId: reg.id, membershipId: tok.membershipId, answers, submittedAt: now.toISOString(), updatedAt: now.toISOString() });
    }
    // Consents are separate records with scope, time, source and wording
    // version. Unticking later withdraws.
    for (const [scope, given] of [['futureDinners', answers.consentFutureDinners], ['mediaProducts', answers.consentMedia]]) {
      const [cur] = await r.find('optins', { emailNorm: reg.emailNorm, scope });
      if (given && !cur) {
        await r.insert('optins', { id: newId(), emailNorm: reg.emailNorm, email: reg.email, scope, wording: CONSENTS[scope], version: CONSENT_VERSION, source: 'dinner-feedback', eventId: event.id, at: now.toISOString() });
      } else if (!given && cur && cur.eventId === event.id) {
        await r.remove('optins', { id: cur.id });
      }
    }
    return { ok: true };
  });
}

// ---------------------------------------------------------------- cron + admin

export async function runCron() {
  const ran = await runScheduler(clockNow());
  return { ran };
}

// `res` is accepted to match the contract signature; nothing is written.
export function requireAdmin(req, res) {
  void res;
  if (!adminConfigured()) return { ok: false };
  return readSession(req, clockNow().getTime());
}

export function adminLogin(req, res, body) {
  if (!adminConfigured()) throw notFound();
  if (!checkPassword(body.password)) throw badRequest('That password is not right.');
  issueSession(res, clockNow().getTime());
  return { ok: true };
}

export function adminLogout(res) {
  clearSession(res);
  return { ok: true };
}

export async function adminAction(req, body) {
  const session = requireAdmin(req);
  if (!session.ok) throw notFound();
  if (!checkCsrf(session, body.csrf)) throw badRequest('Your session token is stale. Reload the page.');
  const { csrf, action, ...args } = body;
  void csrf;
  const out = await runAdminAction(action, args, clockNow());
  return { ok: true, ...out };
}

export { refOf };
