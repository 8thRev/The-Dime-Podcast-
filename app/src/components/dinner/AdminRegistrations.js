// src/components/dinner/AdminRegistrations.js
// Registrations by reference only. A name and email appear solely through
// "Reveal contact", which calls registration.reveal: the server writes an
// audit row, and the contact lives in this component's state until hidden
// or the page is left. It is never in page props, so never in the HTML.

import { useState } from 'react';
import { SEGMENTS, labelOf } from '@/lib/dinner/options';
import { useAdminAction, ActionStatus } from './AdminAction';
import { Badge } from './AdminBadges';
import { Time } from './AdminTime';
import s from './Admin.module.css';

function RevealContact({ registration }) {
  const { run, pending, error, fields } = useAdminAction();
  const [contact, setContact] = useState(null);

  const reveal = async () => {
    const data = await run('registration.reveal', { registrationId: registration.id }, { refresh: false });
    if (data) {
      const c = data.contact || data;
      setContact({ name: c.name || c.firstName || '', email: c.email || '' });
    }
  };

  if (contact) {
    return (
      <span className={s.reveal}>
        <span>
          {contact.name} <span className={s.mono}>{contact.email}</span>
        </span>
        <span className={s.small}>This reveal was logged.</span>
        <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={() => setContact(null)}>
          Hide
        </button>
      </span>
    );
  }
  return (
    <span className={s.actionWrap}>
      <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={reveal} disabled={pending} aria-label={`Reveal contact for ${registration.ref}`}>
        {pending ? 'Working...' : 'Reveal contact'}
      </button>
      <ActionStatus pending={false} error={error} fields={fields} ok={false} />
    </span>
  );
}

export default function AdminRegistrations({ registrations, groups, tz }) {
  const [filter, setFilter] = useState('all');
  const groupAlias = (id) => groups.find((g) => g.id === id)?.alias || (id ? 'Assigned' : '');
  const counts = {
    all: registrations.length,
    verified: registrations.filter((r) => r.verified).length,
    unverified: registrations.filter((r) => !r.verified).length,
    waitlisted: registrations.filter((r) => r.waitlisted).length,
    grouped: registrations.filter((r) => r.groupId).length,
  };
  const shown = registrations.filter((r) => {
    if (filter === 'verified') return r.verified;
    if (filter === 'unverified') return !r.verified;
    if (filter === 'waitlisted') return r.waitlisted;
    if (filter === 'grouped') return Boolean(r.groupId);
    return true;
  });

  return (
    <div>
      <p className={s.p}>
        References and statuses only. Reveal a contact only when you need to reach that person; every reveal is recorded with the time.
      </p>
      <fieldset className={s.fieldset} style={{ marginBottom: 14 }}>
        <legend>Show</legend>
        <div className={s.checks}>
          {Object.entries(counts).map(([k, n]) => (
            <label key={k} className={s.check}>
              <input type="radio" name="reg-filter" value={k} checked={filter === k} onChange={() => setFilter(k)} />
              {k} ({n})
            </label>
          ))}
        </div>
      </fieldset>
      {shown.length === 0 ? (
        <p className={s.p}>No registrations in this view.</p>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">Ref</th>
                <th scope="col">Segment</th>
                <th scope="col">Status</th>
                <th scope="col">Group</th>
                <th scope="col">Signed up</th>
                <th scope="col">Contact</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className={s.mono}>{r.ref}</td>
                  <td>{labelOf(SEGMENTS, r.segment) || r.segment}</td>
                  <td>
                    <span className={s.btnRow}>
                      <Badge>{r.status}</Badge>
                      {r.verified ? <Badge tone="ok">verified</Badge> : <Badge tone="warn">unverified</Badge>}
                      {r.waitlisted && <Badge tone="warn">waitlisted</Badge>}
                    </span>
                  </td>
                  <td>{groupAlias(r.groupId) || <span className={s.small}>None</span>}</td>
                  <td className={s.small}>
                    <Time iso={r.createdAt} tz={tz} withZone={false} />
                  </td>
                  <td>
                    <RevealContact registration={r} />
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
