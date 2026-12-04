// lib/dinner/metrics.js
// Pilot measurement (#120). Every rate is a [numerator, denominator] pair and
// unknown stays unknown: a guest with no attendance mark and no survey answer
// is neither attended nor a no-show. The organizer is excluded from every
// "external" figure so concept demand is not confused with organizer pull.

const POSITIVE = ['great', 'enjoyed'];

export function attendanceOf(reg, feedback) {
  if (reg.attended === 'yes' || reg.attended === 'no') return reg.attended;
  if (feedback?.answers?.attended === 'yes' || feedback?.answers?.attended === 'no') return feedback.answers.attended;
  return 'unknown';
}

export async function computeMetrics(r, event) {
  const regs = await r.find('registrations', { eventId: event.id });
  const members = await r.find('memberships', { eventId: event.id });
  const groups = await r.find('groups', { eventId: event.id });
  const feedbackRows = await r.find('feedback', { eventId: event.id });
  const jobs = await r.find('jobs', { eventId: event.id });
  const observations = await r.find('observations', { eventId: event.id });
  const fb = new Map(feedbackRows.map((f) => [f.registrationId, f]));
  const regById = new Map(regs.map((x) => [x.id, x]));

  // Ever said yes, even if they later canceled: that is the acceptance rate.
  const everAccepted = (regId) => members.some((m) => m.registrationId === regId && (m.acceptedAt || ['accepted', 'confirmed'].includes(m.state)));
  const confirmedIds = new Set(members.filter((m) => m.state === 'confirmed').map((m) => m.registrationId));

  let attended = 0;
  let noShow = 0;
  for (const id of confirmedIds) {
    const a = attendanceOf(regById.get(id) || {}, fb.get(id));
    if (a === 'yes') attended++;
    else if (a === 'no') noShow++;
  }

  const funnel = {
    signups: regs.length,
    verified: regs.filter((x) => x.verifiedAt).length,
    offered: new Set(members.map((m) => m.registrationId)).size,
    accepted: regs.filter((x) => everAccepted(x.id)).length,
    reserved: confirmedIds.size,
    attended,
    canceled: members.filter((m) => m.state === 'canceled' && m.cancelReason === 'guest').length,
    noShow,
    unknown: confirmedIds.size - attended - noShow,
  };

  const answers = feedbackRows.map((f) => f.answers || {});
  const optIns = (scope) => feedbackRows.filter((f) => f.answers?.[scope] === true).length;
  const feedback = {
    sent: jobs.filter((j) => j.kind === 'feedback.send' && j.status === 'sent').length,
    responses: feedbackRows.length,
    positive: answers.filter((a) => POSITIVE.includes(a.experience)).length,
    definitelyAgain: answers.filter((a) => a.again === 'definitely').length,
    metSomeone: answers.filter((a) => a.connection === 'yes').length,
    futureDinnerOptIns: optIns('consentFutureDinners'),
    mediaOptIns: optIns('consentMedia'),
  };

  const tally = (ids) => {
    const rows = ids.map((id) => fb.get(id)).filter(Boolean);
    return {
      confirmed: ids.length,
      attended: ids.filter((id) => attendanceOf(regById.get(id) || {}, fb.get(id)) === 'yes').length,
      responses: rows.length,
      positive: rows.filter((f) => POSITIVE.includes(f.answers?.experience)).length,
      definitelyAgain: rows.filter((f) => f.answers?.again === 'definitely').length,
    };
  };

  const perTable = groups
    .filter((g) => g.status !== 'canceled' || members.some((m) => m.groupId === g.id && m.state === 'confirmed'))
    .map((g) => {
      const ids = members.filter((m) => m.groupId === g.id && m.state === 'confirmed').map((m) => m.registrationId);
      return {
        groupId: g.id,
        alias: g.alias || g.suggestedAlias || null,
        organizerSeated: ids.some((id) => regById.get(id)?.isOrganizer),
        ...tally(ids),
      };
    });

  const externalIds = [...confirmedIds].filter((id) => !regById.get(id)?.isOrganizer);
  const ext = tally(externalIds);
  const external = { confirmed: ext.confirmed, knownAttended: ext.attended, responses: ext.responses, positive: ext.positive, definitelyAgain: ext.definitelyAgain };

  const minTable = event.minTable || 4;
  const viableTable = perTable.some((t) => groups.find((g) => g.id === t.groupId && ['reserved', 'completed'].includes(g.status)) && t.confirmed >= minTable);
  const majorityPositive = external.responses >= 4 && external.positive * 2 > external.responses && external.definitelyAgain * 2 > external.responses;
  const notes = [];
  if (external.responses < 4) notes.push(`Only ${external.responses} external survey responses. Too few to call; the bar is at least 4.`);
  if (funnel.unknown > 0) notes.push(`${funnel.unknown} confirmed guest(s) have unknown attendance. Not counted either way.`);
  if (perTable.length && perTable.every((t) => t.organizerSeated)) notes.push('Every table had the organizer at it, so demand and organizer pull cannot be separated yet.');
  if (external.confirmed && external.knownAttended * 4 < external.confirmed * 3) {
    notes.push('Known attendance is under 75% of confirmed external guests (unknowns count against until reported).');
  }
  notes.push('One small sample. Directional only, not market fit.');

  return {
    funnel,
    feedback,
    perTable,
    external,
    observations: observations.sort((a, b) => (a.at < b.at ? -1 : 1)).map((o) => ({ at: o.at, note: o.note })),
    adminMinutes: event.adminMinutes || 0,
    signal: { viableTable, attendanceRate: [external.knownAttended, external.confirmed], majorityPositive, notes },
  };
}
