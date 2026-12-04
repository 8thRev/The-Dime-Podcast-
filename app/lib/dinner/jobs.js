// lib/dinner/jobs.js
// The outbox runner. Jobs are claimed with a lease (a crashed run is picked
// up again once the lease lapses), re-validated against current state just
// before acting (so a reminder for an offer that was answered, or a send
// whose cutoff passed during an outage, is skipped rather than sent late),
// and retried with exponential backoff. A send failure is never marked sent.

import { withTx } from './store/index.js';
import { deliver, supportEmail } from './mailer.js';
import { renderEmail } from './emails.js';
import { addDays, addMinutes, formatLocalTime, maxIso, minIso, ms } from './time.js';
import { ACTIVE_STATES } from './states.js';
import {
  DEFAULTS,
  countMembers,
  devLogLink,
  expireMember,
  mintToken,
  planEvent,
  raiseAlert,
  refOf,
  setEvent,
  setGroup,
  siteUrl,
  slotOf,
  startsAtOf,
  tokenUrl,
} from './core.js';
import { gateGroup, generateDraft } from './flows.js';
import { purgeEvent } from './purge.js';
import { newSeed } from './random.js';

export const MAX_ATTEMPTS = 5;
const LEASE_MINUTES = 5;
const backoffMinutes = (attempts) => 5 * 2 ** Math.max(0, attempts - 1);

const EMAIL_KINDS = new Set([
  'verify',
  'manage.link',
  'offer.send',
  'waitlist.offer',
  'material.change',
  'rsvp.reminder',
  'plans.confirm',
  'dayof.reminder',
  'cancellation',
  'unmatched.notice',
  'feedback.send',
  'admin.alert',
]);

// Tokens and links in stored copies are replaced, so the outbox never holds
// a working link.
const redact = (text) => String(text || '').replace(/(\/dinner\/[a-z]+\/)[A-Za-z0-9_-]{43}/g, '$1[link]');

export const mapUrl = (venue) =>
  venue.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue.address || venue.name || '')}`;

function lastStart(event) {
  return maxIso(...(event.slots || []).map((s) => s.startsAt)) || `${event.dinnerDate}T23:59:00.000Z`;
}

async function load(r, job) {
  const event = job.eventId ? await r.get('events', job.eventId) : null;
  const reg = job.registrationId ? await r.get('registrations', job.registrationId) : null;
  const m = job.membershipId ? await r.get('memberships', job.membershipId) : null;
  const group = job.groupId ? await r.get('groups', job.groupId) : null;
  const venue = group ? await r.get('venues', group.venueId) : null;
  return { event, reg, m, group, venue };
}

/** Returns { skip } or { message, stored }. Runs inside a transaction. */
async function prepareEmail(r, job, now) {
  const { event, reg, m, group, venue } = await load(r, job);
  const t = now.getTime();
  if (!event || event.purgedAt) return { skip: 'event gone' };
  const ctx = { event, supportEmail: supportEmail() };
  let to = null;
  let link = null;

  if (job.kind === 'admin.alert') {
    to = supportEmail();
    Object.assign(ctx, job.payload || {}, { adminUrl: `${siteUrl()}/dinner/admin` });
  } else {
    if (!reg || reg.purgedAt || !reg.email) return { skip: 'guest gone' };
    to = reg.email;
    ctx.firstName = reg.firstName;
    if (venue) ctx.venue = { ...venue, mapUrl: mapUrl(venue) };
    if (group) {
      ctx.startsAt = startsAtOf(event, group);
      ctx.startsLocalTime = formatLocalTime(ctx.startsAt, event.timezone);
      ctx.alias = group.alias || group.suggestedAlias;
      ctx.tableNote = group.tableNote || null;
      ctx.arrival = event.arrival || null;
    }
    const offerValid = () =>
      m && m.state === 'offered' && (m.version || 1) === (job.version || 1) && t < ms(m.offerExpiresAt) && group && group.status !== 'canceled';
    const startsAt = ctx.startsAt;

    switch (job.kind) {
      case 'verify':
        if (reg.status !== 'interested') return { skip: 'already verified or withdrawn' };
        if (event.status !== 'open') return { skip: 'registration closed' };
        link = ['verify', minIso(addDays(now.toISOString(), 2), event.schedule?.registrationClosesAt)];
        break;
      case 'manage.link':
        if (['withdrawn', 'canceled'].includes(reg.status)) return { skip: 'withdrawn' };
        link = ['manage', addDays(lastStart(event), 1)];
        break;
      case 'offer.send':
      case 'waitlist.offer':
      case 'material.change':
      case 'rsvp.reminder':
        if (!offerValid()) return { skip: 'offer no longer open' };
        ctx.rsvpDeadline = m.offerExpiresAt;
        ctx.guestCount = countMembers(await r.find('memberships', { groupId: group.id })).active;
        ctx.summary = m.material?.summary || '';
        link = ['offer', addDays(startsAt, 1), m.id];
        break;
      case 'plans.confirm':
      case 'dayof.reminder':
        if (!m || m.state !== 'confirmed' || (m.version || 1) !== (job.version || 1)) return { skip: 'no longer confirmed' };
        if (!group || group.status !== 'reserved') return { skip: 'table not reserved' };
        if (t >= ms(startsAt)) return { skip: 'dinner already started' };
        ctx.guestCount = countMembers(await r.find('memberships', { groupId: group.id })).confirmed;
        link = ['plans', addDays(startsAt, 1), m.id];
        break;
      case 'cancellation':
        if (m && ACTIVE_STATES.includes(m.state)) return { skip: 'seat is active again' };
        ctx.reason = job.payload?.reason || null;
        break;
      case 'unmatched.notice':
        if (reg.status !== 'waitlisted') return { skip: 'no longer waitlisted' };
        ctx.reason = reg.unmatchedReason;
        link = ['manage', addDays(lastStart(event), 1)];
        break;
      case 'feedback.send': {
        if (!m || m.state !== 'confirmed' || !group || !['reserved', 'completed'].includes(group.status)) {
          return { skip: 'not a participant' };
        }
        const feedbackAt = event.schedule?.feedbackAt;
        // Late catch-up is fine for a day or two; a week later it is noise.
        if (feedbackAt && t > ms(addDays(feedbackAt, 3))) return { skip: 'too late to ask' };
        link = ['feedback', addDays(maxIso(feedbackAt, now.toISOString()), 7), m.id];
        break;
      }
      default:
        return { skip: `unknown kind ${job.kind}` };
    }
  }

  if (link) {
    const [purpose, expiresAt, membershipId] = link;
    const token = await mintToken(r, { purpose, registrationId: reg.id, eventId: event.id, membershipId: membershipId || null, expiresAt, now });
    ctx.url = tokenUrl(purpose, token);
    devLogLink(purpose, token);
  }
  const rendered = renderEmail(job.kind, ctx);
  return {
    message: { to, ...rendered, ref: reg ? refOf(reg.seq) : null },
    stored: { subject: rendered.subject, text: redact(rendered.text) },
  };
}

/** Non-mail jobs. Returns true when it did something, or a skip note. */
async function runAction(r, job, now) {
  const { event, m, group } = await load(r, job);
  if (!event) return 'event gone';
  switch (job.kind) {
    case 'event.close': {
      if (event.status !== 'open') return 'not open';
      if (now.toISOString() < event.schedule.registrationClosesAt) return 'not yet';
      const closed = await setEvent(r, event, 'closed', { closedAt: now.toISOString() });
      const drafted = await generateDraft(r, closed, newSeed(), now);
      const d = drafted.draft;
      await raiseAlert(
        r,
        drafted,
        'match-ready',
        'Draft tables ready for review',
        `Registration closed. Draft: ${d.groups.length} table(s), ${d.groups.reduce((n, g) => n + g.memberIds.length, 0)} seated, ${d.unmatched.length} unmatched. ` +
          'Review the venues and tables, then approve once. Offers go out automatically at the release time.',
        now
      );
      return true;
    }
    case 'event.purge':
      await purgeEvent(r, event, now);
      return true;
    case 'offer.expire':
      if (!m || (m.version || 1) !== (job.version || 1)) return 'stale';
      return (await expireMember(r, event, m, now)) || 'already answered';
    case 'group.gate': {
      if (!group) return 'group gone';
      const members = await r.find('memberships', { groupId: group.id });
      for (const x of members) if (x.state === 'offered' && !x.waitlist) await expireMember(r, event, x, now);
      const fresh = await r.get('groups', group.id);
      return (await gateGroup(r, event, fresh, now)) || 'already gated';
    }
    case 'group.complete': {
      if (!group || group.status !== 'reserved') return 'not reserved';
      await setGroup(r, group, 'completed', { completedAt: now.toISOString() });
      const open = (await r.find('groups', { eventId: event.id })).filter((g) => !['completed', 'canceled'].includes(g.status));
      if (!open.length && ['offered', 'reserved'].includes(event.status)) await setEvent(r, event, 'completed');
      return true;
    }
    default:
      return `unknown kind ${job.kind}`;
  }
}

async function finish(job, result, now) {
  await withTx(async (r) => {
    const cur = await r.get('jobs', job.id);
    // Another runner took over after our lease lapsed: its result stands.
    if (!cur || cur.status !== 'running' || cur.leaseUntil !== job.leaseUntil) return;
    if (result.status === 'failed') {
      if (cur.attempts >= MAX_ATTEMPTS) {
        await r.update('jobs', job.id, { status: 'failed', leaseUntil: null, lastError: result.error });
        const event = cur.eventId && (await r.get('events', cur.eventId));
        if (event) {
          await raiseAlert(r, event, `job-failed:${job.id}`, 'A message failed to send', `${cur.kind} failed ${cur.attempts} times: ${result.error}. Retry or skip it in the admin.`, now, {
            email: cur.kind !== 'admin.alert',
          });
        }
      } else {
        await r.update('jobs', job.id, {
          status: 'pending',
          leaseUntil: null,
          lastError: result.error,
          runAt: addMinutes(now.toISOString(), backoffMinutes(cur.attempts)),
        });
      }
      return;
    }
    await r.update('jobs', job.id, {
      status: result.status,
      leaseUntil: null,
      lastError: null,
      note: result.note || null,
      delivery: result.delivery || null,
      rendered: result.stored || cur.rendered || null,
      finishedAt: now.toISOString(),
    });
  });
}

function errorNote(err) {
  // Never the message: driver errors can quote row values, which may be PII.
  return err?.name === 'DinnerError' ? err.message : String(err?.code || err?.name || 'error');
}

export async function executeJob(job, now) {
  try {
    if (EMAIL_KINDS.has(job.kind)) {
      const prepared = await withTx((r) => prepareEmail(r, job, now));
      if (prepared.skip) return finish(job, { status: 'skipped', note: prepared.skip }, now);
      const sent = await deliver(prepared.message);
      const note = sent.delivery === 'off' ? 'mail mode off: rendered, not sent' : null;
      return finish(job, { ...sent, note, stored: prepared.stored }, now);
    }
    const out = await withTx((r) => runAction(r, job, now));
    return finish(job, out === true ? { status: 'sent' } : { status: 'skipped', note: out }, now);
  } catch (err) {
    console.error(`[dinner:job] ${job.kind} failed:`, errorNote(err));
    return finish(job, { status: 'failed', error: errorNote(err) }, now);
  }
}

/** Plan every live event, then run what is due. Safe to call concurrently. */
export async function runScheduler(now, { limit = 50 } = {}) {
  await withTx(async (r) => {
    const events = await r.find('events', {});
    for (const e of events) if (!e.paused) await planEvent(r, e, now);
  });
  let ran = 0;
  // Several rounds: a job can create due work (a gate raises an alert).
  for (let round = 0; round < 3 && ran < limit; round++) {
    const claimed = await withTx((r) => r.claimJobs(now.toISOString(), limit - ran, addMinutes(now.toISOString(), LEASE_MINUTES)));
    if (!claimed.length) break;
    for (const job of claimed) {
      await executeJob(job, now);
      ran++;
    }
  }
  return ran;
}

/** Run specific jobs now (e.g. the signup email) instead of waiting a tick. */
export async function runJobsNow(jobIds, now) {
  const lease = addMinutes(now.toISOString(), LEASE_MINUTES);
  for (const id of jobIds) {
    const job = await withTx(async (r) => {
      const j = await r.get('jobs', id);
      if (!j || j.status !== 'pending' || j.runAt > now.toISOString()) return null;
      const event = j.eventId && (await r.get('events', j.eventId));
      if (event && event.paused) return null;
      return r.update('jobs', id, { status: 'running', leaseUntil: lease, attempts: (j.attempts || 0) + 1 });
    });
    if (job) await executeJob(job, now);
  }
}

export const _internals = { slotOf, DEFAULTS, redact };
