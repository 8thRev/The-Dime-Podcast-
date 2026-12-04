// lib/dinner/admin.js
// Admin reads and actions. Every action runs in one transaction with the
// event row locked, is audited (without PII), and re-plans the event's jobs
// before committing, so the outbox always matches what the admin just did.

import { withTx } from './store/index.js';
import { badRequest, conflict, notFound } from './errors.js';
import { AREAS, CUISINES, BUDGETS, DIETARY, COMMENT_MAX } from './options.js';
import { isValidTimezone, parseWhen, addMinutes, minIso, ms } from './time.js';
import { ACTIVE_STATES } from './states.js';
import {
  DEFAULTS,
  audit,
  countMembers,
  ensureJob,
  newId,
  planEvent,
  publicEvent,
  raiseAlert,
  refOf,
  resolveAlerts,
  setEvent,
  setGroup,
  setMember,
  setReg,
  startsAtOf,
  waitlistFill,
} from './core.js';
import { approveDraft, cancelGroup, generateDraft, reservationBrief } from './flows.js';
import { purgeEvent, purgeRegistration } from './purge.js';
import { computeMetrics } from './metrics.js';
import { openTableNote } from './opentable.js';
import { seatedDietary } from './flows.js';

const SCHEDULE_TIMES = ['registrationClosesAt', 'releaseAt', 'rsvpReminderAt', 'rsvpDeadline', 'reservationDeadline', 'feedbackAt'];
const values = (list) => list.map((o) => o.value);
const isUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u);
const int = (v, min, max) => Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;

// ---------------------------------------------------------------- reads

export async function listAdminEvents() {
  return withTx(async (r) => {
    const events = (await r.find('events', {})).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const out = [];
    for (const e of events) {
      const regs = await r.find('registrations', { eventId: e.id });
      const members = await r.find('memberships', { eventId: e.id });
      const live = regs.filter((x) => x.status !== 'withdrawn');
      out.push({
        id: e.id,
        slug: e.slug,
        name: e.name,
        city: e.city,
        dinnerDate: e.dinnerDate,
        status: e.status,
        paused: !!e.paused,
        counts: {
          interested: live.length,
          verified: live.filter((x) => x.verifiedAt).length,
          offered: members.filter((m) => m.state === 'offered').length,
          accepted: members.filter((m) => m.state === 'accepted').length,
          reserved: members.filter((m) => m.state === 'confirmed').length,
        },
      });
    }
    return out;
  });
}

function adminEventShape(e) {
  return {
    ...publicEvent(e),
    id: e.id,
    status: e.status,
    paused: !!e.paused,
    schedule: {
      registrationClosesAt: e.schedule?.registrationClosesAt || null,
      releaseAt: e.schedule?.releaseAt || null,
      rsvpReminderAt: e.schedule?.rsvpReminderAt || null,
      rsvpDeadline: e.schedule?.rsvpDeadline || null,
      waitlistOfferHours: e.schedule?.waitlistOfferHours ?? DEFAULTS.waitlistOfferHours,
      reservationDeadline: e.schedule?.reservationDeadline || null,
      dayOfReminderMinutes: e.schedule?.dayOfReminderMinutes ?? DEFAULTS.dayOfReminderMinutes,
      feedbackAt: e.schedule?.feedbackAt || null,
    },
    minTable: e.minTable ?? DEFAULTS.minTable,
    maxTable: e.maxTable ?? DEFAULTS.maxTable,
    maxGroups: e.maxGroups ?? DEFAULTS.maxGroups,
    arrival: e.arrival || '',
  };
}

const venueShape = (v) => ({
  id: v.id,
  name: v.name,
  address: v.address,
  menuUrl: v.menuUrl,
  bookingUrl: v.bookingUrl,
  distance: v.distance,
  cuisine: v.cuisine,
  costLow: v.costLow,
  costHigh: v.costHigh,
  dietaryNotes: v.dietaryNotes || '',
  dietarySupported: v.dietarySupported || [],
  capacity: v.capacity,
  slotIds: v.slotIds || [],
  cancellationTerms: v.cancellationTerms || '',
  separateChecks: !!v.separateChecks,
  noDeposit: !!v.noDeposit,
  active: v.active !== false,
});

export async function getAdminEvent(eventId) {
  return withTx(async (r) => {
    const e = typeof eventId === 'string' ? await r.get('events', eventId) : null;
    if (!e) return null;
    const regs = (await r.find('registrations', { eventId: e.id })).sort((a, b) => a.seq - b.seq);
    const members = await r.find('memberships', { eventId: e.id });
    const groups = await r.find('groups', { eventId: e.id });
    const venues = await r.find('venues', { eventId: e.id });
    const refById = new Map(regs.map((x) => [x.id, refOf(x.seq)]));
    const groupOut = [];
    for (const g of groups.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) {
      const gm = members.filter((m) => m.groupId === g.id);
      const venue = venues.find((v) => v.id === g.venueId);
      const headcount = countMembers(gm).seated;
      groupOut.push({
        id: g.id,
        venueId: g.venueId,
        slotId: g.slotId,
        status: g.status,
        alias: g.alias || g.suggestedAlias || null,
        reservationRef: g.reservationRef || null,
        capacity: g.capacity,
        members: gm.map((m) => ({ ref: refById.get(m.registrationId), state: m.state, offerExpiresAt: m.offerExpiresAt || null })),
        openTableNote: openTableNote({ headcount, alias: g.alias || g.suggestedAlias || 'The Dime', dietary: await seatedDietary(r, g) }),
        bookingUrl: venue?.bookingUrl || '',
      });
    }
    const jobs = (await r.find('jobs', { eventId: e.id }))
      .sort((a, b) => (a.runAt < b.runAt ? 1 : -1))
      .slice(0, 300)
      .map((j) => ({ id: j.id, kind: j.kind, dedupeKey: j.dedupeKey, status: j.status, attempts: j.attempts, runAt: j.runAt, lastError: j.lastError || null, note: j.note || null, delivery: j.delivery || null }));
    const alerts = (await r.find('alerts', { eventId: e.id, resolvedAt: null }))
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .map((a) => ({ id: a.id, kind: a.kind, title: a.title, message: a.message, at: a.at }));
    return {
      event: adminEventShape(e),
      venues: venues.map(venueShape),
      registrations: regs.map((x) => {
        const live = members.find((m) => m.registrationId === x.id && ACTIVE_STATES.includes(m.state));
        const last = live || members.filter((m) => m.registrationId === x.id).at(-1);
        return {
          id: x.id,
          ref: refOf(x.seq),
          status: x.status,
          segment: x.segment,
          verified: !!x.verifiedAt,
          createdAt: x.createdAt,
          groupId: last?.groupId || null,
          waitlisted: x.status === 'waitlisted',
          organizer: !!x.isOrganizer,
          attended: x.attended || 'unknown',
        };
      }),
      draft: e.draft
        ? {
            seed: e.draft.seed,
            groups: e.draft.groups.map((g) => ({ key: g.key, venueId: g.venueId, slotId: g.slotId, capacity: g.capacity, members: g.members, reasons: g.reasons })),
            unmatched: e.draft.unmatched.map((u) => ({ ref: u.ref, reason: u.reason })),
          }
        : null,
      groups: groupOut,
      jobs,
      alerts,
      adminMinutes: e.adminMinutes || 0,
    };
  });
}

export async function getEventMetrics(eventId) {
  return withTx(async (r) => {
    const e = typeof eventId === 'string' ? await r.get('events', eventId) : null;
    return e ? computeMetrics(r, e) : null;
  });
}

// ---------------------------------------------------------------- validation

function validateEvent(input, existing) {
  const errors = {};
  const merged = { ...(existing || {}), ...input, schedule: { ...(existing?.schedule || {}), ...(input.schedule || {}) } };
  const tz = merged.timezone;
  if (!isValidTimezone(tz)) errors.timezone = 'Use an IANA timezone, e.g. America/Denver.';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(merged.slug || '') || merged.slug.length > 60) errors.slug = 'Lowercase letters, numbers and hyphens.';
  for (const k of ['name', 'conference', 'city']) {
    if (typeof merged[k] !== 'string' || !merged[k].trim() || merged[k].length > 120) errors[k] = 'Required, under 120 characters.';
  }
  if (merged.dinnerDate && !/^\d{4}-\d{2}-\d{2}$/.test(merged.dinnerDate)) errors.dinnerDate = 'Use YYYY-MM-DD.';
  const out = {
    slug: merged.slug,
    name: merged.name?.trim(),
    conference: merged.conference?.trim(),
    city: merged.city?.trim(),
    timezone: tz,
    dinnerDate: merged.dinnerDate || null,
    seatsNote: merged.seatsNote ? String(merged.seatsNote).slice(0, 200) : null,
    arrival: merged.arrival ? String(merged.arrival).slice(0, 1000) : '',
    budgets: Array.isArray(merged.budgets) ? merged.budgets.filter((b) => values(BUDGETS).includes(b)) : values(BUDGETS),
    cuisines: Array.isArray(merged.cuisines) ? merged.cuisines.filter((c) => values(CUISINES).includes(c)) : values(CUISINES),
    areas: Array.isArray(merged.areas) ? merged.areas.filter((a) => values(AREAS).includes(a)) : values(AREAS),
    minTable: Number(merged.minTable ?? DEFAULTS.minTable),
    maxTable: Number(merged.maxTable ?? DEFAULTS.maxTable),
    maxGroups: Number(merged.maxGroups ?? DEFAULTS.maxGroups),
  };
  if (!int(out.minTable, 2, 20) || !int(out.maxTable, out.minTable, 20)) errors.maxTable = 'Minimum 2 or more, maximum at least the minimum.';
  if (!int(out.maxGroups, 1, 10)) errors.maxGroups = 'Between 1 and 10 tables.';

  out.slots = (Array.isArray(merged.slots) ? merged.slots : []).map((s, i) => {
    const startsAt = isValidTimezone(tz) ? parseWhen(s.startsAt, tz) : null;
    if (!startsAt) errors[`slots.${i}`] = 'Each slot needs a start time.';
    return { id: s.id && /^[a-z0-9-]{1,20}$/i.test(s.id) ? s.id : `s${i + 1}`, label: String(s.label || '').slice(0, 60), startsAt };
  });

  const sch = {};
  for (const k of SCHEDULE_TIMES) {
    const v = merged.schedule[k];
    if (v == null || v === '') sch[k] = null;
    else {
      sch[k] = isValidTimezone(tz) ? parseWhen(v, tz) : null;
      if (!sch[k]) errors[`schedule.${k}`] = 'Not a valid time.';
    }
  }
  sch.waitlistOfferHours = Number(merged.schedule.waitlistOfferHours ?? DEFAULTS.waitlistOfferHours);
  sch.dayOfReminderMinutes = Number(merged.schedule.dayOfReminderMinutes ?? DEFAULTS.dayOfReminderMinutes);
  if (!(sch.waitlistOfferHours > 0 && sch.waitlistOfferHours <= 72)) errors['schedule.waitlistOfferHours'] = 'Between 1 and 72 hours.';
  if (!int(sch.dayOfReminderMinutes, 15, 720)) errors['schedule.dayOfReminderMinutes'] = 'Between 15 and 720 minutes.';
  out.schedule = sch;
  if (Object.keys(errors).length) throw badRequest('Some event fields need fixing.', errors);
  return out;
}

function assertPublishable(e, now) {
  const errors = {};
  const s = e.schedule || {};
  for (const k of SCHEDULE_TIMES) if (!s[k]) errors[`schedule.${k}`] = 'Required before publishing.';
  if (!e.slots?.length) errors.slots = 'Add at least one dinner time.';
  if (!e.dinnerDate) errors.dinnerDate = 'Required before publishing.';
  if (!e.budgets?.length || !e.cuisines?.length || !e.areas?.length) errors.options = 'Offer at least one budget, cuisine and distance.';
  if (!Object.keys(errors).length) {
    const firstStart = e.slots.map((x) => x.startsAt).sort()[0];
    const lastStart = e.slots.map((x) => x.startsAt).sort().at(-1);
    const order = [
      ['registrationClosesAt', s.registrationClosesAt > now.toISOString(), 'Must be in the future.'],
      ['releaseAt', s.releaseAt >= s.registrationClosesAt, 'Must be at or after registration closes.'],
      ['rsvpReminderAt', s.rsvpReminderAt >= s.releaseAt && s.rsvpReminderAt < s.rsvpDeadline, 'Must fall between release and the RSVP deadline.'],
      ['rsvpDeadline', s.rsvpDeadline > s.releaseAt, 'Must be after release.'],
      ['reservationDeadline', s.reservationDeadline >= s.rsvpDeadline && s.reservationDeadline < firstStart, 'Must be after the RSVP deadline and before dinner.'],
      ['feedbackAt', s.feedbackAt > lastStart, 'Must be after dinner.'],
    ];
    for (const [k, ok, msg] of order) if (!ok) errors[`schedule.${k}`] = msg;
  }
  if (Object.keys(errors).length) throw badRequest('The event is not ready to publish.', errors);
}

function validateVenue(input, event) {
  const errors = {};
  const v = {
    name: String(input.name || '').trim().slice(0, 120),
    address: String(input.address || '').trim().slice(0, 200),
    menuUrl: input.menuUrl || '',
    bookingUrl: input.bookingUrl || '',
    mapUrl: input.mapUrl || '',
    distance: input.distance,
    cuisine: input.cuisine,
    costLow: Number(input.costLow),
    costHigh: Number(input.costHigh),
    dietaryNotes: String(input.dietaryNotes || '').slice(0, COMMENT_MAX),
    dietarySupported: Array.isArray(input.dietarySupported) ? input.dietarySupported.filter((d) => values(DIETARY).includes(d)) : [],
    capacity: Number(input.capacity),
    slotIds: Array.isArray(input.slotIds) ? input.slotIds.filter((s) => (event.slots || []).some((x) => x.id === s)) : [],
    cancellationTerms: String(input.cancellationTerms || '').slice(0, COMMENT_MAX),
    separateChecks: input.separateChecks === true,
    noDeposit: input.noDeposit === true,
    active: input.active !== false,
  };
  if (!v.name) errors.name = 'Required.';
  if (!v.address) errors.address = 'Required.';
  if (!isUrl(v.menuUrl)) errors.menuUrl = 'A verified http(s) menu link.';
  if (v.bookingUrl && !isUrl(v.bookingUrl)) errors.bookingUrl = 'An http(s) link.';
  if (v.mapUrl && !isUrl(v.mapUrl)) errors.mapUrl = 'An http(s) link.';
  if (!values(AREAS).includes(v.distance)) errors.distance = 'Pick a distance.';
  if (!values(CUISINES).includes(v.cuisine) || v.cuisine === 'flexible') errors.cuisine = 'Pick a cuisine.';
  if (!(v.costLow > 0) || !(v.costHigh >= v.costLow) || v.costHigh > 500) errors.costHigh = 'Low and high per person, all in.';
  if (!int(v.capacity, 2, 40)) errors.capacity = 'Seats you can actually get, 2 to 40.';
  if (!v.slotIds.length) errors.slotIds = 'Pick the dinner times this venue can do.';
  if (Object.keys(errors).length) throw badRequest('Some venue fields need fixing.', errors);
  return v;
}

// ---------------------------------------------------------------- actions

async function eventFor(r, eventId) {
  const e = typeof eventId === 'string' ? await r.get('events', eventId) : null;
  if (!e) throw notFound('No such event.');
  await r.lockEvent(e.id);
  return r.get('events', e.id);
}

async function groupFor(r, event, groupId) {
  const g = typeof groupId === 'string' ? await r.get('groups', groupId) : null;
  if (!g || g.eventId !== event.id) throw notFound('No such table.');
  return g;
}

async function regFor(r, event, registrationId) {
  const reg = typeof registrationId === 'string' ? await r.get('registrations', registrationId) : null;
  if (!reg || reg.eventId !== event.id) throw notFound('No such registration.');
  return reg;
}

const ACTIONS = {
  async 'event.save'(r, args, now) {
    const input = args.event || args;
    if (args.eventId) {
      const e = await eventFor(r, args.eventId);
      const v = validateEvent(input, e);
      const next = await r.update('events', e.id, v);
      await audit(r, e.id, 'event.save', {}, now);
      return { event: adminEventShape(next) };
    }
    const v = validateEvent(input, null);
    const e = await r.insert('events', { id: newId(), ...v, status: 'draft', paused: false, adminMinutes: 0, createdAt: now.toISOString() });
    await audit(r, e.id, 'event.create', {}, now);
    return { event: adminEventShape(e), eventId: e.id };
  },
  async 'event.publish'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    assertPublishable(e, now);
    return { event: adminEventShape(await setEvent(r, e, 'open', { publishedAt: now.toISOString() })) };
  },
  async 'event.close'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    return { event: adminEventShape(await setEvent(r, e, 'closed', { closedAt: now.toISOString() })) };
  },
  async 'event.pause'(r, args) {
    const e = await eventFor(r, args.eventId);
    return { event: adminEventShape(await r.update('events', e.id, { paused: true })) };
  },
  async 'event.resume'(r, args) {
    const e = await eventFor(r, args.eventId);
    return { event: adminEventShape(await r.update('events', e.id, { paused: false })) };
  },
  async 'event.cancel'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    for (const g of await r.find('groups', { eventId: e.id })) await cancelGroup(r, e, g, args.reason, now);
    for (const reg of await r.find('registrations', { eventId: e.id, status: ['interested', 'verified', 'waitlisted'] })) {
      const wasVerified = reg.status !== 'interested';
      await setReg(r, reg, 'canceled');
      if (wasVerified) {
        await ensureJob(r, { eventId: e.id, kind: 'cancellation', dedupeKey: `evt:${e.id}:reg:${reg.id}:cancellation`, runAt: now.toISOString(), reschedule: false, registrationId: reg.id, payload: { reason: args.reason || null }, now });
      }
    }
    return { event: adminEventShape(await setEvent(r, e, 'canceled', { canceledAt: now.toISOString() })) };
  },
  async 'venue.save'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const input = args.venue || args;
    const v = validateVenue(input, e);
    if (input.id) {
      const cur = await r.get('venues', input.id);
      if (!cur || cur.eventId !== e.id) throw notFound('No such venue.');
      return { venue: venueShape(await r.update('venues', cur.id, v)) };
    }
    const venue = await r.insert('venues', { id: newId(), eventId: e.id, ...v, createdAt: now.toISOString() });
    return { venue: venueShape(venue) };
  },
  async 'venue.archive'(r, args) {
    const e = await eventFor(r, args.eventId);
    const cur = await r.get('venues', args.venueId);
    if (!cur || cur.eventId !== e.id) throw notFound('No such venue.');
    return { venue: venueShape(await r.update('venues', cur.id, { active: false })) };
  },
  async 'match.generate'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const seed = typeof args.seed === 'string' && args.seed.trim() ? args.seed.trim().slice(0, 40) : undefined;
    const next = await generateDraft(r, e, seed, now);
    return { draft: next.draft };
  },
  async 'match.approve'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const out = await approveDraft(r, e, now);
    return { groupIds: out.groupIds };
  },
  async 'group.reserve'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const g = await groupFor(r, e, args.groupId);
    const members = await r.find('memberships', { groupId: g.id });
    const seated = members.filter((m) => ['accepted', 'confirmed'].includes(m.state));
    const minTable = e.minTable ?? DEFAULTS.minTable;
    const capacity = Number(args.confirmedCapacity);
    const reservationRef = String(args.reservationRef || '').trim().slice(0, 120);
    const alias = String(args.alias || '').trim().slice(0, 80);
    if (!reservationRef || !alias) throw badRequest('Record the reservation reference and the name it is under.', { reservationRef: !reservationRef ? 'Required.' : undefined, alias: !alias ? 'Required.' : undefined });
    if (seated.length < minTable) throw conflict(`Only ${seated.length} accepted. The minimum to book is ${minTable}.`);
    if (!int(capacity, seated.length, 40)) throw conflict(`Confirmed capacity must cover the ${seated.length} accepted guests. Never book fewer seats than people.`);
    if (!['offered', 'awaiting-reservation', 'reserved'].includes(g.status)) throw conflict(`This table is ${g.status}.`);
    const next = await setGroup(r, g, 'reserved', { reservationRef, alias, tableNote: args.tableNote ? String(args.tableNote).slice(0, 200) : null, capacity, reservedAt: now.toISOString() });
    for (const m of seated.filter((x) => x.state === 'accepted')) {
      await setMember(r, m, 'confirmed', { confirmedAt: now.toISOString() });
      const reg = await r.get('registrations', m.registrationId);
      await setReg(r, reg, 'confirmed');
    }
    if (['offered'].includes(e.status)) await setEvent(r, e, 'reserved');
    await resolveAlerts(r, e.id, `reserve:${g.id}`, now);
    await resolveAlerts(r, e.id, `below-minimum:${g.id}`, now);
    return { group: { id: next.id, status: next.status, alias, capacity } };
  },
  async 'group.materialChange'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const g = await groupFor(r, e, args.groupId);
    const summary = String(args.summary || '').trim().slice(0, 400);
    if (!summary) throw badRequest('Say what changed.', { summary: 'Required.' });
    if (['canceled', 'completed'].includes(g.status)) throw conflict(`This table is ${g.status}.`);
    const startsAt = startsAtOf(e, g);
    const deadline = minIso(addMinutes(now.toISOString(), (e.schedule?.waitlistOfferHours ?? DEFAULTS.waitlistOfferHours) * 60), addMinutes(startsAt, -60));
    if (ms(deadline) <= now.getTime()) throw conflict('Too close to dinner to ask for fresh RSVPs. Cancel the table instead.');
    for (const m of (await r.find('memberships', { groupId: g.id })).filter((x) => ACTIVE_STATES.includes(x.state))) {
      await setMember(r, m, 'offered', { version: (m.version || 1) + 1, material: { summary, at: now.toISOString() }, offerExpiresAt: deadline, sendAt: now.toISOString(), confirmedAt: null });
      const reg = await r.get('registrations', m.registrationId);
      await setReg(r, reg, 'offered');
    }
    const next = await setGroup(r, g, 'offered', { gateVersion: (g.gateVersion || 1) + 1, gateAfter: deadline, materialSummary: summary });
    if (e.status === 'reserved') await setEvent(r, e, 'offered');
    return { group: { id: next.id, status: next.status }, rsvpDeadline: deadline };
  },
  async 'group.cancel'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const g = await groupFor(r, e, args.groupId);
    const next = await cancelGroup(r, e, g, args.reason, now);
    return { group: { id: next.id, status: next.status } };
  },
  async 'registration.reveal'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const reg = await regFor(r, e, args.registrationId);
    // Logged by ref and time only, never the revealed values.
    await audit(r, e.id, 'registration.reveal', { ref: refOf(reg.seq) }, now);
    return { firstName: reg.firstName, email: reg.email };
  },
  async 'registration.organizer'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const reg = await regFor(r, e, args.registrationId);
    await r.update('registrations', reg.id, { isOrganizer: args.organizer === true });
    await audit(r, e.id, 'registration.organizer', { ref: refOf(reg.seq), organizer: args.organizer === true }, now);
    return {};
  },
  async 'registration.delete'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const reg = await regFor(r, e, args.registrationId);
    const live = (await r.find('memberships', { registrationId: reg.id, active: true }))[0];
    if (live) {
      await setMember(r, live, live.state === 'offered' ? 'withdrawn' : 'canceled', { cancelReason: 'guest', canceledAt: now.toISOString() });
      const g = await r.get('groups', live.groupId);
      if (g) await waitlistFill(r, e, g, now);
    }
    if (!['withdrawn', 'canceled', 'declined', 'expired'].includes(reg.status)) {
      await r.update('registrations', reg.id, { status: 'withdrawn', withdrawnAt: now.toISOString() });
    }
    await purgeRegistration(r, await r.get('registrations', reg.id), now);
    await audit(r, e.id, 'registration.delete', { ref: refOf(reg.seq) }, now);
    return {};
  },
  async 'attendance.mark'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const reg = await regFor(r, e, args.registrationId);
    if (!['yes', 'no', 'unknown'].includes(args.attended)) throw badRequest('yes, no or unknown.');
    await r.update('registrations', reg.id, { attended: args.attended });
    await audit(r, e.id, 'attendance.mark', { ref: refOf(reg.seq), attended: args.attended }, now);
    return {};
  },
  async 'job.retry'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const j = await r.get('jobs', args.jobId);
    if (!j || j.eventId !== e.id) throw notFound('No such job.');
    if (!['failed', 'skipped'].includes(j.status)) throw conflict(`This job is ${j.status}.`);
    await r.update('jobs', j.id, { status: 'pending', runAt: now.toISOString(), attempts: 0, lastError: null, leaseUntil: null });
    await resolveAlerts(r, e.id, `job-failed:${j.id}`, now);
    return {};
  },
  async 'job.skip'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const j = await r.get('jobs', args.jobId);
    if (!j || j.eventId !== e.id) throw notFound('No such job.');
    if (!['pending', 'failed'].includes(j.status)) throw conflict(`This job is ${j.status}.`);
    await r.update('jobs', j.id, { status: 'skipped', note: 'skipped by admin', leaseUntil: null });
    await resolveAlerts(r, e.id, `job-failed:${j.id}`, now);
    return {};
  },
  async 'feedback.schedule'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    if (!e.schedule?.feedbackAt) throw conflict('Set the feedback time in the schedule first.');
    await planEvent(r, e, now);
    const jobs = (await r.find('jobs', { eventId: e.id })).filter((j) => j.kind === 'feedback.send');
    return { scheduled: jobs.length, runAt: e.schedule.feedbackAt };
  },
  async 'observation.add'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const note = String(args.note || '').trim();
    if (!note || note.length > COMMENT_MAX) throw badRequest(`A note under ${COMMENT_MAX} characters.`);
    await r.insert('observations', { id: newId(), eventId: e.id, at: now.toISOString(), note });
    return {};
  },
  async 'minutes.add'(r, args) {
    const e = await eventFor(r, args.eventId);
    const minutes = Number(args.minutes);
    if (!int(minutes, 1, 600)) throw badRequest('Whole minutes, 1 to 600.');
    const next = await r.update('events', e.id, { adminMinutes: (e.adminMinutes || 0) + minutes });
    return { adminMinutes: next.adminMinutes };
  },
  async 'alert.dismiss'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    const a = await r.get('alerts', args.alertId);
    if (!a || a.eventId !== e.id) throw notFound('No such alert.');
    await r.update('alerts', a.id, { resolvedAt: now.toISOString() });
    return {};
  },
  async 'data.purge'(r, args, now) {
    const e = await eventFor(r, args.eventId);
    return purgeEvent(r, e, now);
  },
};

export const ADMIN_ACTIONS = Object.keys(ACTIONS);

export async function runAdminAction(action, args, now) {
  const fn = ACTIONS[action];
  if (!fn) throw badRequest('Unknown action.');
  if (action !== 'event.save' && !args.eventId) throw badRequest('eventId is required.');
  return withTx(async (r) => {
    const out = await fn(r, args, now);
    const eventId = args.eventId || out.eventId;
    if (eventId) {
      const e = await r.get('events', eventId);
      if (e && !['event.save'].includes(action)) await audit(r, e.id, action, {}, now);
      if (e && !e.paused) await planEvent(r, e, now);
    }
    return out;
  });
}

export { reservationBrief, raiseAlert };
