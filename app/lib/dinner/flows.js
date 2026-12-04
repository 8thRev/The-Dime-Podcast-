// lib/dinner/flows.js
// Multi-step flows shared by admin actions and scheduled jobs: drafting and
// approving tables, the reservation hand-off and cancellations.

import { conflict } from './errors.js';
import { matchGuests } from './matcher.js';
import { newSeed } from './random.js';
import { ACTIVE_STATES } from './states.js';
import { openTableNote } from './opentable.js';
import { formatLocal, ms } from './time.js';
import {
  DEFAULTS,
  newId,
  refOf,
  setEvent,
  setGroup,
  setMember,
  setReg,
  countMembers,
  raiseAlert,
  resolveAlerts,
  ensureJob,
  startsAtOf,
  audit,
} from './core.js';

const ELIGIBLE = ['verified', 'waitlisted'];

async function eligibleGuests(r, event) {
  const regs = await r.find('registrations', { eventId: event.id, status: ELIGIBLE });
  const seated = new Set((await r.find('memberships', { eventId: event.id, active: true })).map((m) => m.registrationId));
  return regs.filter((reg) => !seated.has(reg.id));
}

async function liveGroups(r, event) {
  return (await r.find('groups', { eventId: event.id })).filter((g) => g.status !== 'canceled');
}

/** Build (or rebuild) the draft. Existing groups and their seats are kept. */
export async function generateDraft(r, event, seed, now) {
  if (!['closed', 'matching', 'offered', 'reserved'].includes(event.status)) {
    throw conflict('Close registration before matching.');
  }
  const venues = await r.find('venues', { eventId: event.id });
  const regs = await eligibleGuests(r, event);
  const existingGroups = await liveGroups(r, event);
  const result = matchGuests({
    event: { ...DEFAULTS, ...event },
    venues,
    registrations: regs,
    existingGroups,
    seed: seed || newSeed(),
  });
  const byId = new Map(regs.map((x) => [x.id, x]));
  const draft = {
    seed: result.seed,
    createdAt: now.toISOString(),
    groups: result.groups.map((g) => ({ ...g, members: g.memberIds.map((id) => refOf(byId.get(id).seq)) })),
    unmatched: result.unmatched.map((u) => ({ id: u.id, ref: refOf(byId.get(u.id).seq), reason: u.reason })),
  };
  const next = event.status === 'closed' ? await setEvent(r, event, 'matching', { draft }) : await r.update('events', event.id, { draft });
  await audit(r, event.id, 'match.generate', { seed: draft.seed, groups: draft.groups.length, unmatched: draft.unmatched.length }, now);
  return next;
}

/** Turn the approved draft into groups and offers. One approval releases all. */
export async function approveDraft(r, event, now) {
  const draft = event.draft;
  if (!draft) throw conflict('Generate a draft first.');
  const s = event.schedule || {};
  if (!s.rsvpDeadline || ms(s.rsvpDeadline) <= now.getTime()) {
    throw conflict('The RSVP deadline has passed. Move it later before approving.');
  }
  const eligible = new Map((await eligibleGuests(r, event)).map((x) => [x.id, x]));
  for (const g of draft.groups) {
    if (!g.memberIds.every((id) => eligible.has(id))) {
      throw conflict('Guests changed since this draft was made. Generate it again.');
    }
  }
  const sendAt = s.releaseAt && ms(s.releaseAt) > now.getTime() ? s.releaseAt : now.toISOString();
  const created = [];
  const already = (await r.find('groups', { eventId: event.id })).length;
  for (const [i, dg] of draft.groups.entries()) {
    const group = await r.insert('groups', {
      id: newId(),
      eventId: event.id,
      status: 'offered',
      venueId: dg.venueId,
      slotId: dg.slotId,
      capacity: dg.capacity,
      seed: draft.seed,
      alias: null,
      suggestedAlias: `The Dime table ${String.fromCharCode(65 + already + i)}`,
      reservationRef: null,
      tableNote: null,
      gateVersion: 1,
      createdAt: now.toISOString(),
    });
    for (const id of dg.memberIds) {
      await r.insert('memberships', {
        id: newId(),
        eventId: event.id,
        groupId: group.id,
        registrationId: id,
        state: 'offered',
        active: true,
        version: 1,
        waitlist: false,
        material: null,
        offerExpiresAt: s.rsvpDeadline,
        sendAt,
        createdAt: now.toISOString(),
      });
      await setReg(r, eligible.get(id), 'offered');
    }
    created.push(group.id);
  }
  for (const u of draft.unmatched) {
    const reg = eligible.get(u.id);
    if (reg && reg.status === 'verified') await setReg(r, reg, 'waitlisted', { unmatchedReason: u.reason });
    else if (reg) await r.update('registrations', reg.id, { unmatchedReason: u.reason });
  }
  const fields = { draft: null, approvedAt: event.approvedAt || now.toISOString(), seed: event.seed || draft.seed };
  const next = event.status === 'matching' ? await setEvent(r, event, 'offered', fields) : await r.update('events', event.id, fields);
  await resolveAlerts(r, event.id, 'match-ready', now);
  await audit(r, event.id, 'match.approve', { seed: draft.seed, groups: created.length }, now);
  return { event: next, groupIds: created };
}

export async function seatedDietary(r, group) {
  const members = (await r.find('memberships', { groupId: group.id })).filter((m) => ['accepted', 'confirmed'].includes(m.state));
  const regs = await r.find('registrations', { id: members.map((m) => m.registrationId) });
  return regs.flatMap((x) => x.dietary || []);
}

/** Everything the admin needs to book, in one message. */
export async function reservationBrief(r, event, group) {
  const venue = await r.get('venues', group.venueId);
  const members = await r.find('memberships', { groupId: group.id });
  const headcount = countMembers(members).seated;
  const alias = group.alias || group.suggestedAlias || 'The Dime';
  const note = openTableNote({ headcount, alias, dietary: await seatedDietary(r, group) });
  return {
    headcount,
    note,
    text: [
      `Confirmed headcount: ${headcount}`,
      `Restaurant: ${venue?.name}, ${venue?.address}`,
      `Time: ${formatLocal(startsAtOf(event, group), event.timezone)}`,
      `Book here: ${venue?.bookingUrl || 'no booking link on file'}`,
      `Cancellation terms: ${venue?.cancellationTerms || 'not recorded'}`,
      `Book by: ${formatLocal(event.schedule?.reservationDeadline, event.timezone)}`,
      'Book the actual headcount, never more. Then record the reservation in the admin so the confirmations go out.',
      '',
      'Reservation note to paste:',
      note,
    ].join('\n'),
  };
}

/** The RSVP gate: stop waiting and hand the table to a person. */
export async function gateGroup(r, event, group, now) {
  if (group.status !== 'offered') return false;
  const members = await r.find('memberships', { groupId: group.id });
  const seated = countMembers(members).seated;
  await setGroup(r, group, 'awaiting-reservation', { gatedAt: now.toISOString() });
  const minTable = event.minTable || DEFAULTS.minTable;
  const name = group.alias || group.suggestedAlias || 'Table';
  if (seated >= minTable) {
    const brief = await reservationBrief(r, event, group);
    await raiseAlert(r, event, `reserve:${group.id}`, `Book ${name}: ${seated} confirmed`, brief.text, now);
  } else {
    await raiseAlert(
      r,
      event,
      `below-minimum:${group.id}`,
      `${name} is below the minimum`,
      `${seated} accepted, minimum is ${minTable}. Cancel the table (guests are told automatically) or re-offer. ` +
        'Combining tables needs fresh consent from every guest.',
      now
    );
  }
  return true;
}

/** Cancel a group and tell every guest who still held or wanted a seat. */
export async function cancelGroup(r, event, group, reason, now) {
  if (group.status === 'canceled') return group;
  const members = await r.find('memberships', { groupId: group.id });
  for (const m of members.filter((x) => ACTIVE_STATES.includes(x.state))) {
    await setMember(r, m, 'canceled', { cancelReason: 'event', canceledAt: now.toISOString() });
    const reg = await r.get('registrations', m.registrationId);
    if (reg && ['offered', 'accepted', 'confirmed'].includes(reg.status)) await setReg(r, reg, 'canceled');
    await ensureJob(r, {
      eventId: event.id,
      kind: 'cancellation',
      dedupeKey: `evt:${event.id}:grp:${group.id}:reg:${m.registrationId}:cancellation`,
      runAt: now.toISOString(),
      reschedule: false,
      registrationId: m.registrationId,
      groupId: group.id,
      membershipId: m.id,
      payload: { reason: reason || null },
      now,
    });
  }
  const next = await setGroup(r, group, 'canceled', { canceledAt: now.toISOString() });
  await resolveAlerts(r, event.id, `reserve:${group.id}`, now);
  await resolveAlerts(r, event.id, `below-minimum:${group.id}`, now);
  return next;
}
