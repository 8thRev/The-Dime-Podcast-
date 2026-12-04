// src/components/dinner/AdminMetrics.js
// Pilot measurement blocks for #120. Two rules run through every block:
//   1. A rate is always "numerator / denominator", with the unknown count
//      beside it. A percentage alone hides how small the sample is.
//   2. Unknown stays unknown. Nonrespondents are not satisfied, unreported
//      guests did not attend, and the organizer's table is never counted as
//      independent evidence (the external block excludes the organizer).

import { AdminActionForm } from './AdminAction';
import { Badge } from './AdminBadges';
import { Time } from './AdminTime';
import s from './Admin.module.css';

function pct(n, d) {
  if (!d) return null;
  return Math.round((n / d) * 100);
}

export function Rate({ label, n, d, unknown, note }) {
  const p = pct(n, d);
  const parts = [];
  if (p !== null) parts.push(`${p}%`);
  else parts.push('no denominator yet');
  if (unknown != null) parts.push(`${unknown} unknown`);
  return (
    <div className={s.stat}>
      <dt className={s.statLabel}>{label}</dt>
      <dd className={s.statValue} style={{ marginInlineStart: 0 }}>
        {n} / {d}
        <span className={s.statSub}>{parts.join(', ')}</span>
        {note && <span className={s.statSub}>{note}</span>}
      </dd>
    </div>
  );
}

function Count({ label, value, note }) {
  return (
    <div className={s.stat}>
      <dt className={s.statLabel}>{label}</dt>
      <dd className={s.statValue} style={{ marginInlineStart: 0 }}>
        {value}
        {note && <span className={s.statSub}>{note}</span>}
      </dd>
    </div>
  );
}

export function FunnelBlock({ funnel: f }) {
  return (
    <dl className={s.statGrid}>
      <Count label="Signups" value={f.signups} />
      <Rate label="Verified / signups" n={f.verified} d={f.signups} />
      <Rate label="Offered / verified" n={f.offered} d={f.verified} />
      <Rate label="Accepted / offered" n={f.accepted} d={f.offered} />
      <Rate label="Reserved / accepted" n={f.reserved} d={f.accepted} />
      <Rate label="Known attended / reserved" n={f.attended} d={f.reserved} unknown={f.unknown} />
      <Count label="Canceled" value={f.canceled} />
      <Count label="No-show (reported)" value={f.noShow} />
      <Count label="Attendance unknown" value={f.unknown} note="Not assumed either way" />
    </dl>
  );
}

export function FeedbackBlock({ feedback: fb }) {
  const noResponse = Math.max(0, fb.sent - fb.responses);
  return (
    <>
      <dl className={s.statGrid}>
        <Rate label="Responses / surveys sent" n={fb.responses} d={fb.sent} unknown={noResponse} note="Unknown = no response" />
        <Rate label="Positive / responses" n={fb.positive} d={fb.responses} unknown={noResponse} />
        <Rate label="Definitely again / responses" n={fb.definitelyAgain} d={fb.responses} unknown={noResponse} />
        <Rate label="Met someone / responses" n={fb.metSomeone} d={fb.responses} unknown={noResponse} />
        <Rate label="Future dinner opt-in / responses" n={fb.futureDinnerOptIns} d={fb.responses} />
        <Rate label="Media opt-in / responses" n={fb.mediaOptIns} d={fb.responses} />
      </dl>
      <p className={s.small} style={{ marginTop: 10 }}>
        Positive means &quot;Had a great time&quot; or &quot;Enjoyed it&quot;. Denominators are all responses, including guests who said they did not attend.
        Opt-ins are counted from separately consented, unchecked-by-default boxes.
      </p>
    </>
  );
}

export function PerTableBlock({ perTable }) {
  if (!perTable.length) return <p className={s.p}>No tables yet.</p>;
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead>
          <tr>
            <th scope="col">Table</th>
            <th scope="col">Organizer seated</th>
            <th scope="col" className={s.num}>
              Confirmed
            </th>
            <th scope="col" className={s.num}>
              Known attended
            </th>
            <th scope="col" className={s.num}>
              Responses
            </th>
            <th scope="col" className={s.num}>
              Positive
            </th>
            <th scope="col" className={s.num}>
              Definitely again
            </th>
          </tr>
        </thead>
        <tbody>
          {perTable.map((t, i) => (
            <tr key={t.groupId}>
              <td>{t.alias || `Table ${i + 1}`}</td>
              <td>{t.organizerSeated ? <Badge tone="warn">yes</Badge> : <Badge tone="ok">no, independent</Badge>}</td>
              <td className={s.num}>{t.confirmed}</td>
              <td className={s.num}>
                {t.attended} / {t.confirmed}
              </td>
              <td className={s.num}>
                {t.responses} / {t.confirmed}
              </td>
              <td className={s.num}>
                {t.positive} / {t.responses}
              </td>
              <td className={s.num}>
                {t.definitelyAgain} / {t.responses}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExternalBlock({ external: x, unknownAttendance }) {
  return (
    <dl className={s.statGrid}>
      <Count label="Confirmed external guests" value={x.confirmed} />
      <Rate label="Known attended / confirmed" n={x.knownAttended} d={x.confirmed} unknown={unknownAttendance} note="Unknown is event-wide" />
      <Rate label="Responses / confirmed" n={x.responses} d={x.confirmed} unknown={Math.max(0, x.confirmed - x.responses)} />
      <Rate label="Positive / responses" n={x.positive} d={x.responses} />
      <Rate label="Definitely again / responses" n={x.definitelyAgain} d={x.responses} />
    </dl>
  );
}

const STATE_LABEL = { met: 'Met', not: 'Not met', unknown: 'Unknown' };
const STATE_TONE = { met: 'ok', not: 'danger', unknown: 'warn' };

// The directional continuation signal from #120, as a checklist. Each item is
// judged conservatively: "unknown" whenever outstanding attendance reports or
// survey responses could still change the answer.
export function signalChecklist(m) {
  const { signal, external: x, funnel: f, feedback: fb, perTable } = m;
  const [an, ad] = signal.attendanceRate || [0, 0];
  const pendingResponses = Math.max(0, fb.sent - fb.responses);
  const items = [];

  items.push({
    key: 'viable',
    text: 'At least one viable table (minimum four confirmed)',
    detail: `${perTable.length} ${perTable.length === 1 ? 'table' : 'tables'} recorded`,
    state: signal.viableTable ? 'met' : f.reserved > 0 || perTable.length > 0 ? 'not' : 'unknown',
  });

  let attend;
  if (!ad) attend = 'unknown';
  else if (an / ad >= 0.75) attend = 'met';
  else if ((an + f.unknown) / ad >= 0.75) attend = 'unknown';
  else attend = 'not';
  items.push({
    key: 'attend',
    text: 'At least 75% of confirmed external guests known to attend',
    detail: `${an} / ${ad}${f.unknown ? `, ${f.unknown} unknown` : ''}`,
    state: attend,
  });

  items.push({
    key: 'responses',
    text: 'At least 4 external survey responses',
    detail: `${x.responses} / ${x.confirmed} confirmed external guests`,
    state: x.responses >= 4 ? 'met' : pendingResponses > 0 && x.responses + pendingResponses >= 4 ? 'unknown' : 'not',
  });

  const majority = (n) => {
    if (!x.responses) return 'unknown';
    return n * 2 > x.responses ? 'met' : 'not';
  };
  items.push({
    key: 'positive',
    text: 'Majority of external responses positive',
    detail: `${x.positive} / ${x.responses}`,
    state: majority(x.positive),
  });
  items.push({
    key: 'repeat',
    text: 'Majority of external responses would definitely do it again',
    detail: `${x.definitelyAgain} / ${x.responses}`,
    state: majority(x.definitelyAgain),
  });

  items.push({
    key: 'ideal',
    text: 'Ideally: an unsolicited repeat request or referral, or an explicit future dinner opt-in',
    detail:
      fb.futureDinnerOptIns > 0
        ? `${fb.futureDinnerOptIns} future dinner ${fb.futureDinnerOptIns === 1 ? 'opt-in' : 'opt-ins'}`
        : 'No opt-ins yet. Check your observations for unsolicited requests or referrals.',
    state: fb.futureDinnerOptIns > 0 ? 'met' : 'unknown',
  });

  const independent = perTable.some((t) => !t.organizerSeated);
  items.push({
    key: 'stronger',
    text: 'Stronger signal: two successful tables, one without the organizer',
    detail: `${perTable.length} ${perTable.length === 1 ? 'table' : 'tables'}, ${independent ? 'one independent' : 'none independent'}`,
    state: perTable.length >= 2 && independent ? 'unknown' : 'not',
    note: perTable.length >= 2 && independent ? 'Judge each table against the items above.' : null,
  });

  return items;
}

export function SignalChecklist({ metrics }) {
  const items = signalChecklist(metrics);
  return (
    <>
      <ul className={s.checklist}>
        {items.map((it) => (
          <li key={it.key} className={s.checkItem}>
            <span>
              <Badge tone={STATE_TONE[it.state]}>{STATE_LABEL[it.state]}</Badge>
            </span>
            <span>
              {it.text}
              <span className={s.statSub}>{it.detail}</span>
              {it.note && <span className={s.statSub}>{it.note}</span>}
            </span>
          </li>
        ))}
      </ul>
      {metrics.signal.notes?.length > 0 && (
        <ul className={s.observations} style={{ marginTop: 12 }}>
          {metrics.signal.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Observations({ observations, tz }) {
  return (
    <div>
      {observations.length === 0 ? (
        <p className={s.p}>None yet. Record unsolicited repeat requests, referrals and logistics problems as they happen.</p>
      ) : (
        <ul className={s.observations}>
          {observations.map((o, i) => (
            <li key={`${o.at}-${i}`}>
              <span className={s.statSub} style={{ marginTop: 0 }}>
                <Time iso={o.at} tz={tz} />
              </span>
              {o.note}
            </li>
          ))}
        </ul>
      )}
      <div className={s.card}>
        <AdminActionForm
          action="observation.add"
          submitLabel="Add observation"
          resetOnSuccess
          doneText="Added."
          toArgs={(fd) => {
            const note = String(fd.get('note') || '').trim();
            return note ? { note } : 'Write the observation first.';
          }}
        >
          <div className={s.field}>
            <label className={s.label} htmlFor="obs-note">
              Observation
            </label>
            <textarea id="obs-note" name="note" rows={3} maxLength={600} aria-describedby="obs-hint" />
            <span className={s.hint} id="obs-hint">
              What happened, not who. No names, no contact details, nothing from a private conversation.
            </span>
          </div>
        </AdminActionForm>
      </div>
    </div>
  );
}

// Aggregate counts only: no refs, no observation text (free text could carry
// a name), no group ids. Built in the browser from props already on screen.
export function metricsCsv(m, eventSlug) {
  const rows = [['section', 'metric', 'numerator', 'denominator', 'unknown']];
  const add = (section, metric, n, d = '', u = '') => rows.push([section, metric, n, d, u]);
  const f = m.funnel;
  add('funnel', 'signups', f.signups);
  add('funnel', 'verified', f.verified, f.signups);
  add('funnel', 'offered', f.offered, f.verified);
  add('funnel', 'accepted', f.accepted, f.offered);
  add('funnel', 'reserved', f.reserved, f.accepted);
  add('funnel', 'attended', f.attended, f.reserved, f.unknown);
  add('funnel', 'canceled', f.canceled);
  add('funnel', 'no_show', f.noShow);
  const fb = m.feedback;
  const nr = Math.max(0, fb.sent - fb.responses);
  add('feedback', 'responses', fb.responses, fb.sent, nr);
  add('feedback', 'positive', fb.positive, fb.responses, nr);
  add('feedback', 'definitely_again', fb.definitelyAgain, fb.responses, nr);
  add('feedback', 'met_someone', fb.metSomeone, fb.responses, nr);
  add('feedback', 'future_dinner_opt_in', fb.futureDinnerOptIns, fb.responses);
  add('feedback', 'media_opt_in', fb.mediaOptIns, fb.responses);
  const x = m.external;
  add('external', 'confirmed', x.confirmed);
  add('external', 'known_attended', x.knownAttended, x.confirmed);
  add('external', 'responses', x.responses, x.confirmed);
  add('external', 'positive', x.positive, x.responses);
  add('external', 'definitely_again', x.definitelyAgain, x.responses);
  m.perTable.forEach((t, i) => {
    const sec = `table_${i + 1}${t.organizerSeated ? '_organizer' : '_independent'}`;
    add(sec, 'attended', t.attended, t.confirmed);
    add(sec, 'responses', t.responses, t.confirmed);
    add(sec, 'positive', t.positive, t.responses);
    add(sec, 'definitely_again', t.definitelyAgain, t.responses);
  });
  add('operator', 'admin_minutes', m.adminMinutes);
  add('operator', 'observations_count', m.observations.length);
  const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(',')).join('\n');
  return { csv, filename: `table-for-six-${eventSlug}-aggregates.csv` };
}

export function CsvButton({ metrics, eventSlug }) {
  const download = () => {
    const { csv, filename } = metricsCsv(metrics, eventSlug);
    const url = URL.createObjectURL(new Blob([`${csv}\n`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={download}>
      Export aggregate CSV
    </button>
  );
}
