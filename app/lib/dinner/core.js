// lib/dinner/core.js
// Shared building blocks for the service, the job runner and admin actions:
// shapes, tokens, state changes, the waitlist and the job planner. Every
// function takes `r`, the repo of the current transaction, so callers decide
// the transaction boundary.

import { randomUUID } from 'node:crypto';
import { UniqueViolation, conflict } from './errors.js';
import { ACTIVE_STATES, SEATED_STATES, assertTransition } from './states.js';
import { newToken, hashToken, looksLikeToken, tokenPath } from './tokens.js';
import { addDays, addHours, addMinutes, minIso, maxIso, ms } from './time.js';
import { compatible } from './matcher.js';
import { shuffle } from './random.js';
import { supportEmail } from './mailer.js';

export const newId = () => randomUUID();
export const siteUrl = () => (process.env.SITE_URL || 'https://dimepodcast.com').replace(/\/+$/, '');
export const refOf = (seq) => `R-${String(seq).padStart(4, '0')}`;
export const tokenUrl = (purpose, token) => `${siteUrl()}${tokenPath(purpose, token)}`;

export const DEFAULTS = { minTable: 4, maxTable: 8, maxGroups: 2, waitlistOfferHours: 3, dayOfReminderMinutes: 120 };
export const RETENTION_DAYS = 90;
// Smallest window worth offering a waitlist seat in. Less than this and the
// guest cannot reasonably answer before the seat is needed.
export const MIN_OFFER_WINDOW_MINUTES = 30;

// Dev only: print minted links so local pages can be clicked through without
// a mail transport. Never in production, never with a real database.
export function devLogLink(purpose, token, label = purpose) {
  if (process.env.NODE_ENV === 'production' || process.env.DINNER_STORE !== 'memory') return;
  if (process.env.DINNER_DEV_LOG_LINKS === '0') return;
  console.log(`[dinner dev] ${label}: ${tokenUrl(purpose, token)}`);
}

// ---------------------------------------------------------------- shapes

export function publicEvent(e) {
  return {
    slug: e.slug,
    name: e.name,
    conference: e.conference,
    city: e.city,
    timezone: e.timezone,
    status: e.status === 'open' ? 'open' : 'closed',
    dinnerDate: e.dinnerDate,
    registrationClosesAt: e.schedule?.registrationClosesAt || null,
    slots: (e.slots || []).map((s) => ({ id: s.id, label: s.label, startsAt: s.startsAt })),
    budgets: e.budgets || [],
    cuisines: e.cuisines || [],
    areas: e.areas || [],
    seatsNote: e.seatsNote || null,
    supportEmail: supportEmail(),
  };
}

export function prefsOf(reg) {
  return {
    firstName: reg.firstName,
    segment: reg.segment,
    experience: reg.experience || null,
    region: reg.region || null,
    starter: reg.starter || null,
    slotIds: reg.slotIds || [],
    budget: reg.budget,
    cuisines: reg.cuisines || [],
    areas: reg.areas || [],
    dietary: reg.dietary || [],
    shareRegion: !!reg.shareRegion,
    shareStarter: !!reg.shareStarter,
    shareExperience: !!reg.shareExperience,
  };
}

export const slotOf = (event, slotId) => (event.slots || []).find((s) => s.id === slotId) || null;
export const startsAtOf = (event, group) => slotOf(event, group.slotId)?.startsAt || null;

// ---------------------------------------------------------------- tokens

export async function mintToken(r, { purpose, registrationId, eventId, membershipId = null, expiresAt, now }) {
  const token = newToken();
  await r.insert('tokens', {
    id: newId(),
    tokenHash: hashToken(token),
    purpose,
    registrationId,
    eventId,
    membershipId,
    expiresAt,
    createdAt: now.toISOString(),
    consumedAt: null,
  });
  return token;
}

/** { state: 'invalid' } | { state: 'expired', event } | { state: 'ok', tok, reg, event } */
export async function lookupToken(r, purpose, token, now) {
  if (!looksLikeToken(token)) return { state: 'invalid' };
  const [tok] = await r.find('tokens', { tokenHash: hashToken(token) });
  if (!tok || tok.purpose !== purpose) return { state: 'invalid' };
  const reg = await r.get('registrations', tok.registrationId);
  const event = reg && (await r.get('events', tok.eventId));
  if (!reg || !event || reg.purgedAt) return { state: 'invalid' };
  if (ms(tok.expiresAt) <= now.getTime()) return { state: 'expired', event };
  return { state: 'ok', tok, reg, event };
}

// ---------------------------------------------------------------- state

export async function setMember(r, m, to, extra = {}) {
  assertTransition('membership', m.state, to);
  return r.update('memberships', m.id, { ...extra, state: to, active: ACTIVE_STATES.includes(to) });
}

export async function setReg(r, reg, to, extra = {}) {
  if (reg.status === to) return Object.keys(extra).length ? r.update('registrations', reg.id, extra) : reg;
  assertTransition('registration', reg.status, to);
  return r.update('registrations', reg.id, { ...extra, status: to });
}

export async function setGroup(r, g, to, extra = {}) {
  if (g.status === to) return Object.keys(extra).length ? r.update('groups', g.id, extra) : g;
  assertTransition('group', g.status, to);
  return r.update('groups', g.id, { ...extra, status: to });
}

export async function setEvent(r, e, to, extra = {}) {
  if (e.status === to) return Object.keys(extra).length ? r.update('events', e.id, extra) : e;
  assertTransition('event', e.status, to);
  return r.update('events', e.id, { ...extra, status: to });
}

export function countMembers(members) {
  const c = { offered: 0, accepted: 0, confirmed: 0, seated: 0, active: 0 };
  for (const m of members) {
    if (m.state in c) c[m.state]++;
    if (SEATED_STATES.includes(m.state)) c.seated++;
    if (ACTIVE_STATES.includes(m.state)) c.active++;
  }
  return c;
}

export async function audit(r, eventId, action, detail = {}, now) {
  await r.insert('audit', { id: newId(), eventId: eventId || null, at: now.toISOString(), action, ...detail });
}

// ---------------------------------------------------------------- jobs

/**
 * Insert a job unless its dedupe key exists. A pending job whose schedule
 * moved (admin edited a time) is moved with it; anything already run is
 * left alone, which is what makes replays and repeated planning harmless.
 */
export async function ensureJob(r, spec, cache) {
  const existing = cache?.get(spec.dedupeKey) || (await r.find('jobs', { dedupeKey: spec.dedupeKey }))[0];
  if (existing) {
    if (existing.status === 'pending' && spec.reschedule !== false && existing.runAt !== spec.runAt) {
      const moved = await r.update('jobs', existing.id, { runAt: spec.runAt });
      cache?.set(spec.dedupeKey, moved);
      return moved;
    }
    return existing;
  }
  const row = {
    id: newId(),
    eventId: spec.eventId || null,
    dedupeKey: spec.dedupeKey,
    kind: spec.kind,
    status: 'pending',
    runAt: spec.runAt,
    leaseUntil: null,
    attempts: 0,
    registrationId: spec.registrationId || null,
    groupId: spec.groupId || null,
    membershipId: spec.membershipId || null,
    version: spec.version ?? null,
    payload: spec.payload || null,
    lastError: null,
    createdAt: spec.now ? spec.now.toISOString() : new Date().toISOString(),
  };
  try {
    const job = await r.insert('jobs', row);
    cache?.set(spec.dedupeKey, job);
    return job;
  } catch (err) {
    if (err instanceof UniqueViolation) return (await r.find('jobs', { dedupeKey: spec.dedupeKey }))[0];
    throw err;
  }
}

// ---------------------------------------------------------------- alerts

/** An alert is only raised for something a person has to act on. */
export async function raiseAlert(r, event, key, title, message, now, { email = true } = {}) {
  const [existing] = await r.find('alerts', { eventId: event.id, key });
  if (existing && !existing.resolvedAt) return existing;
  const alert = existing
    ? await r.update('alerts', existing.id, { resolvedAt: null, title, message, at: now.toISOString() })
    : await r.insert('alerts', { id: newId(), eventId: event.id, key, kind: key.split(':')[0], title, message, at: now.toISOString(), resolvedAt: null });
  if (email) {
    await ensureJob(r, {
      eventId: event.id,
      kind: 'admin.alert',
      dedupeKey: `evt:${event.id}:alert:${key}:${now.toISOString()}`,
      runAt: now.toISOString(),
      reschedule: false,
      payload: { title, message },
      now,
    });
  }
  return alert;
}

export async function resolveAlerts(r, eventId, keyPrefix, now) {
  const alerts = await r.find('alerts', { eventId, resolvedAt: null });
  for (const a of alerts) if (a.key.startsWith(keyPrefix)) await r.update('alerts', a.id, { resolvedAt: now.toISOString() });
}

// ---------------------------------------------------------------- waitlist

/**
 * Offer free seats in `group` to compatible waitlisted guests, in seeded
 * order, never beyond the group's capacity and never in a window too short
 * to answer. Before the reservation the window ends at the reservation
 * deadline; after it, at the day-of reminder.
 */
export async function waitlistFill(r, event, group, now) {
  if (!['offered', 'awaiting-reservation', 'reserved'].includes(group.status)) return 0;
  if (event.paused || ['canceled', 'completed'].includes(event.status)) return 0;
  const startsAt = startsAtOf(event, group);
  const s = event.schedule || {};
  const windowEnd =
    group.status === 'reserved'
      ? addMinutes(startsAt, -(s.dayOfReminderMinutes ?? DEFAULTS.dayOfReminderMinutes))
      : minIso(s.reservationDeadline, startsAt);
  const expires = minIso(addHours(now.toISOString(), s.waitlistOfferHours ?? DEFAULTS.waitlistOfferHours), windowEnd);
  if (ms(expires) - now.getTime() < MIN_OFFER_WINDOW_MINUTES * 60000) return 0;

  const members = await r.find('memberships', { groupId: group.id });
  const free = (group.capacity || 0) - countMembers(members).active;
  if (free <= 0) return 0;

  const venue = await r.get('venues', group.venueId);
  const waiting = (await r.find('registrations', { eventId: event.id, status: 'waitlisted' })).sort((a, b) => a.seq - b.seq);
  const candidates = shuffle(waiting, `${event.seed || event.id}:${group.id}:waitlist`).filter((reg) => compatible(reg, venue, group.slotId));

  let offered = 0;
  for (const reg of candidates.slice(0, free)) {
    try {
      await r.insert('memberships', {
        id: newId(),
        eventId: event.id,
        groupId: group.id,
        registrationId: reg.id,
        state: 'offered',
        active: true,
        version: 1,
        waitlist: true,
        material: null,
        offerExpiresAt: expires,
        sendAt: now.toISOString(),
        createdAt: now.toISOString(),
      });
    } catch (err) {
      if (err instanceof UniqueViolation) continue;
      throw err;
    }
    await setReg(r, reg, 'offered');
    offered++;
  }
  if (offered < free && !candidates.length) {
    const seated = countMembers(members).seated;
    await raiseAlert(
      r,
      event,
      `waitlist-exhausted:${group.id}:${seated}`,
      'Waitlist is empty',
      `Table ${group.alias || group.id.slice(0, 8)} has ${free} open seat(s) and no compatible guest is waiting. ` +
        `Seated now: ${seated}. Minimum to proceed: ${event.minTable || DEFAULTS.minTable}. No replacement is promised to anyone.`,
      now
    );
  }
  return offered;
}

/** Expire one unanswered offer and pass the seat on. */
export async function expireMember(r, event, m, now) {
  if (m.state !== 'offered' || ms(m.offerExpiresAt) > now.getTime()) return false;
  await setMember(r, m, 'expired', { expiredAt: now.toISOString() });
  const reg = await r.get('registrations', m.registrationId);
  if (reg && reg.status === 'offered') await setReg(r, reg, 'expired');
  const group = await r.get('groups', m.groupId);
  if (group) await waitlistFill(r, event, group, now);
  return true;
}

// ---------------------------------------------------------------- planner

/**
 * Derive every job the event should have from its current state and make
 * sure each exists. Run on every cron tick and after admin actions, so a
 * missed tick, a schedule edit or a crashed run all converge on the same
 * set of jobs. The runner re-checks each job before acting, so a job made
 * stale by a later change is skipped, never sent.
 */
export async function planEvent(r, event, now) {
  if (event.status === 'draft' || event.purgedAt) return;
  const s = event.schedule || {};
  const existing = await r.find('jobs', { eventId: event.id });
  const cache = new Map(existing.map((j) => [j.dedupeKey, j]));
  const E = `evt:${event.id}`;
  const ensure = (spec) => ensureJob(r, { eventId: event.id, now, ...spec }, cache);

  if (event.dinnerDate) {
    await ensure({ kind: 'event.purge', dedupeKey: `${E}:purge`, runAt: addDays(`${event.dinnerDate}T12:00:00.000Z`, RETENTION_DAYS) });
  }
  if (event.status === 'canceled') return;
  if (event.status === 'open' && s.registrationClosesAt) {
    await ensure({ kind: 'event.close', dedupeKey: `${E}:close`, runAt: s.registrationClosesAt });
  }

  const groups = await r.find('groups', { eventId: event.id });
  const members = await r.find('memberships', { eventId: event.id });
  for (const g of groups) {
    const startsAt = startsAtOf(event, g);
    const G = `${E}:grp:${g.id}`;
    for (const m of members.filter((x) => x.groupId === g.id)) {
      const M = `${G}:reg:${m.registrationId}`;
      const v = m.version || 1;
      if (m.state === 'offered' && g.status !== 'canceled') {
        const kind = m.material ? 'material.change' : m.waitlist ? 'waitlist.offer' : 'offer.send';
        await ensure({
          kind,
          dedupeKey: `${M}:${kind}:v${v}:${m.id}`,
          runAt: maxIso(m.sendAt, event.approvedAt) || now.toISOString(),
          registrationId: m.registrationId,
          groupId: g.id,
          membershipId: m.id,
          version: v,
        });
        if (kind === 'offer.send' && s.rsvpReminderAt && s.rsvpReminderAt < m.offerExpiresAt) {
          await ensure({ kind: 'rsvp.reminder', dedupeKey: `${M}:rsvp.reminder:v${v}:${m.id}`, runAt: s.rsvpReminderAt, registrationId: m.registrationId, groupId: g.id, membershipId: m.id, version: v });
        }
        await ensure({ kind: 'offer.expire', dedupeKey: `${M}:offer.expire:v${v}:${m.id}`, runAt: m.offerExpiresAt, registrationId: m.registrationId, groupId: g.id, membershipId: m.id, version: v });
      }
      if (m.state === 'confirmed' && g.status === 'reserved') {
        const base = { registrationId: m.registrationId, groupId: g.id, membershipId: m.id, version: v };
        await ensure({ ...base, kind: 'plans.confirm', dedupeKey: `${M}:plans.confirm:v${v}:${m.id}`, runAt: m.confirmedAt || now.toISOString(), reschedule: false });
        await ensure({ ...base, kind: 'dayof.reminder', dedupeKey: `${M}:dayof:v${v}:${m.id}`, runAt: addMinutes(startsAt, -(s.dayOfReminderMinutes ?? DEFAULTS.dayOfReminderMinutes)) });
      }
      // One survey per participant, ever: keyed on the registration alone.
      if (s.feedbackAt && m.state === 'confirmed') {
        await ensure({ kind: 'feedback.send', dedupeKey: `${E}:reg:${m.registrationId}:feedback`, runAt: s.feedbackAt, registrationId: m.registrationId, groupId: g.id, membershipId: m.id });
      }
    }
    if (g.status === 'offered' && s.rsvpDeadline) {
      await ensure({ kind: 'group.gate', dedupeKey: `${G}:gate:${g.gateVersion || 1}`, runAt: maxIso(s.rsvpDeadline, g.gateAfter), groupId: g.id });
    }
    if (g.status === 'reserved' && startsAt) {
      await ensure({ kind: 'group.complete', dedupeKey: `${G}:complete`, runAt: addHours(startsAt, 6), groupId: g.id });
    }
  }

  for (const reg of await r.find('registrations', { eventId: event.id, status: 'waitlisted' })) {
    if (reg.unmatchedReason) {
      await ensure({ kind: 'unmatched.notice', dedupeKey: `${E}:reg:${reg.id}:unmatched`, runAt: maxIso(event.approvedAt, s.releaseAt) || now.toISOString(), registrationId: reg.id, reschedule: false });
    }
  }
}

export function assertOpenForChanges(event) {
  if (event.status === 'canceled') throw conflict('This dinner was canceled.');
}
