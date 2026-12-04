// src/components/dinner/AdminOps.js
// The smaller dashboard sections: action alerts, the jobs/outbox table,
// attendance marking and admin minutes.

import AdminAction, { AdminActionForm } from './AdminAction';
import { Badge } from './AdminBadges';
import { Time } from './AdminTime';
import s from './Admin.module.css';

// Only what needs a human. The backend decides what counts; an empty list
// says so plainly rather than rendering an empty box.
export function AdminAlerts({ alerts, tz }) {
  if (!alerts.length) {
    return <div className={s.allClear}>Nothing needs you right now. Routine steps run on schedule.</div>;
  }
  return (
    <ul className={s.alerts}>
      {alerts.map((a, i) => (
        <li key={`${a.kind}-${a.at}-${i}`} className={s.alert}>
          <span className={s.alertKind}>{String(a.kind).replace(/[._-]/g, ' ')}</span>
          {a.message}
          {a.at && (
            <span className={s.small}>
              {' '}
              (<Time iso={a.at} tz={tz} />)
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

const JOB_ORDER = { failed: 0, running: 1, pending: 2, sent: 3, skipped: 4 };

export function AdminJobs({ jobs, tz, mailMode }) {
  const sorted = [...jobs].sort((a, b) => (JOB_ORDER[a.status] ?? 9) - (JOB_ORDER[b.status] ?? 9) || String(a.runAt).localeCompare(String(b.runAt)));
  const failed = jobs.filter((j) => j.status === 'failed').length;
  return (
    <div className={s.stack}>
      <p className={s.p}>
        Mail mode is <strong>{mailMode}</strong>. {failed > 0 ? `${failed} failed ${failed === 1 ? 'job needs' : 'jobs need'} a retry or a skip.` : 'No failed jobs.'}{' '}
        Retrying a job never sends twice: each has a dedupe key.
      </p>
      <div className={s.btnRow}>
        <AdminAction
          action="feedback.schedule"
          label="Schedule feedback emails now"
          small
          confirm="Queue the feedback email for every eligible guest? It is normally scheduled automatically; duplicates are not sent."
          doneText="Queued."
        />
      </div>
      {sorted.length === 0 ? (
        <p className={s.p}>No jobs yet.</p>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Status</th>
                <th scope="col" className={s.num}>
                  Tries
                </th>
                <th scope="col">Runs at</th>
                <th scope="col">Last error</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((j) => (
                <tr key={j.id}>
                  <td>
                    {j.kind}
                    <div className={`${s.mono} ${s.small}`} style={{ wordBreak: 'break-all' }}>
                      {j.dedupeKey}
                    </div>
                  </td>
                  <td>
                    <Badge tone={{ failed: 'danger', sent: 'ok', running: 'info' }[j.status] || 'neutral'}>{j.status}</Badge>
                  </td>
                  <td className={s.num}>{j.attempts}</td>
                  <td className={s.small}>
                    <Time iso={j.runAt} tz={tz} />
                  </td>
                  <td>{j.lastError ? <span className={s.errText}>{j.lastError}</span> : <span className={s.small}>None</span>}</td>
                  <td>
                    {(j.status === 'failed' || j.status === 'pending') && (
                      <span className={s.btnRow}>
                        {j.status === 'failed' && <AdminAction action="job.retry" args={{ jobId: j.id }} label="Retry" small doneText="Queued." />}
                        <AdminAction action="job.skip" args={{ jobId: j.id }} label="Skip" small confirm="Skip this job? It will not run." doneText="Skipped." />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const ATTEND = [
  ['yes', 'Attended'],
  ['no', 'No-show'],
  ['unknown', 'Unknown'],
];

// Attendance is unknown until someone reports it. Nothing here defaults to
// "attended", and nothing infers it from a survey response.
export function AdminAttendance({ registrations, groups }) {
  const seated = [];
  for (const g of groups) {
    if (g.status === 'canceled') continue;
    for (const m of g.members) {
      if (m.state !== 'accepted') continue;
      const r = registrations.find((x) => x.ref === m.ref);
      if (r) seated.push({ r, alias: g.alias || g.id });
    }
  }
  if (!seated.length) return <p className={s.p}>No accepted guests yet.</p>;
  return (
    <div>
      <p className={s.p}>Mark after the dinner, from what you saw or the restaurant told you. Leave unknown if you do not know.</p>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Ref</th>
              <th scope="col">Table</th>
              <th scope="col">Attendance</th>
            </tr>
          </thead>
          <tbody>
            {seated.map(({ r, alias }) => {
              const current = r.attended || 'unknown';
              return (
                <tr key={r.id}>
                  <td className={s.mono}>{r.ref}</td>
                  <td>{alias}</td>
                  <td>
                    <span className={s.btnRow} role="group" aria-label={`Attendance for ${r.ref}`}>
                      {ATTEND.map(([value, label]) => (
                        <AdminAttendButton key={value} registrationId={r.id} value={value} label={label} pressed={current === value} />
                      ))}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminAttendButton({ registrationId, value, label, pressed }) {
  if (pressed) {
    return (
      <button type="button" className={`${s.btn} ${s.btnSmall} ${s.btnPressed}`} aria-pressed="true" disabled>
        {label}
      </button>
    );
  }
  return <AdminAction action="attendance.mark" args={{ registrationId, attended: value }} label={label} small doneText="Saved." />;
}

export function AdminMinutes({ minutes }) {
  return (
    <div className={s.cols}>
      <div className={s.card}>
        <p className={s.statLabel}>Coordination time logged</p>
        <p className={s.statValue}>{minutes} min</p>
        <span className={s.statSub}>Pilot measure from #120: actual operator minutes, not an estimate.</span>
      </div>
      <div className={s.card}>
        <AdminActionForm
          action="minutes.add"
          submitLabel="Log minutes"
          resetOnSuccess
          doneText="Logged."
          toArgs={(fd) => {
            const m = Number(fd.get('minutes'));
            return Number.isInteger(m) && m > 0 && m <= 600 ? { minutes: m } : 'Enter whole minutes, 1 to 600.';
          }}
        >
          <div className={s.field}>
            <label className={s.label} htmlFor="minutes-add">
              Minutes spent just now
            </label>
            <input id="minutes-add" name="minutes" type="number" min={1} max={600} step={1} inputMode="numeric" required />
          </div>
        </AdminActionForm>
      </div>
    </div>
  );
}
