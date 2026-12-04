// src/components/dinner/AdminGroups.js
// Approved groups: member RSVP states, offer expiries, and the reservation
// gate. Booking is a manual OpenTable (or direct) step in V1: this shows the
// booking link and the copy-ready note the backend generated from the
// confirmed headcount and alias, then records what the restaurant confirmed
// (group.reserve), which triggers the final confirmation emails.

import { useRef, useState } from 'react';
import AdminAction, { AdminActionForm } from './AdminAction';
import { Badge } from './AdminBadges';
import { Time } from './AdminTime';
import s from './Admin.module.css';

const MEMBER_TONE = { offered: 'warn', accepted: 'ok', declined: 'neutral', expired: 'neutral', withdrawn: 'neutral', canceled: 'neutral' };

function CopyNote({ id, text }) {
  const ref = useRef(null);
  const [msg, setMsg] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg('Copied.');
    } catch {
      // Clipboard API blocked (no permission or not a secure context): select
      // the text so a keyboard copy works.
      ref.current?.focus();
      ref.current?.select();
      setMsg('Selected. Press Ctrl+C or Cmd+C to copy.');
    }
  };
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        Reservation note (paste into the OpenTable special request or read it to the restaurant)
      </label>
      <textarea id={id} ref={ref} className={s.copyBox} readOnly value={text} />
      <span className={s.formFoot}>
        <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={copy}>
          Copy note
        </button>
        <span className={s.status} role="status" aria-live="polite">
          {msg && <span className={s.statusOk}>{msg}</span>}
        </span>
      </span>
    </div>
  );
}

function ReserveForm({ group, accepted, venue }) {
  const k = group.id;
  const toArgs = (fd) => {
    const str = (n) => String(fd.get(n) || '').trim();
    const confirmedCapacity = Number(str('confirmedCapacity'));
    if (!str('reservationRef')) return 'Enter the reservation reference the restaurant or OpenTable gave you.';
    if (!str('alias')) return 'Enter the name the table is booked under.';
    if (!(confirmedCapacity >= 1)) return 'Enter the seat count the restaurant confirmed.';
    if (confirmedCapacity < accepted) return `Confirmed seats (${confirmedCapacity}) are fewer than accepted guests (${accepted}). Book the actual headcount.`;
    if (venue && venue.capacity && confirmedCapacity > venue.capacity) return `That is more than the venue's recorded capacity (${venue.capacity}).`;
    return { groupId: group.id, reservationRef: str('reservationRef'), alias: str('alias'), confirmedCapacity, tableNote: str('tableNote') };
  };
  return (
    <AdminActionForm
      action="group.reserve"
      toArgs={toArgs}
      submitLabel={group.reservationRef ? 'Update reservation' : 'Mark reserved'}
      confirm={group.reservationRef ? 'Update the recorded reservation? Guests are emailed only if a detail they see changed.' : `Mark this table reserved for ${accepted}? Final confirmations go out to accepted guests.`}
      doneText="Recorded."
    >
      <div className={s.fieldGrid}>
        <div className={s.field}>
          <label className={s.label} htmlFor={`res-ref-${k}`}>
            Reservation reference
          </label>
          <input id={`res-ref-${k}`} name="reservationRef" defaultValue={group.reservationRef || ''} autoComplete="off" required />
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor={`res-alias-${k}`}>
            Booked under (alias)
          </label>
          <input id={`res-alias-${k}`} name="alias" defaultValue={group.alias || ''} autoComplete="off" required />
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor={`res-cap-${k}`}>
            Seats confirmed
          </label>
          <input id={`res-cap-${k}`} name="confirmedCapacity" type="number" min={1} max={20} defaultValue={group.capacity || accepted || ''} required />
        </div>
        <div className={`${s.field} ${s.fieldWide}`}>
          <label className={s.label} htmlFor={`res-note-${k}`}>
            Table note for guests (optional)
          </label>
          <input id={`res-note-${k}`} name="tableNote" placeholder="Round table at the back, ask for the Dime table" autoComplete="off" />
          <span className={s.hint}>Shown on guests&apos; plans page. No names or personal details.</span>
        </div>
      </div>
    </AdminActionForm>
  );
}

function GroupCard({ group, venue, slot, tz, minTable }) {
  const accepted = group.members.filter((m) => m.state === 'accepted').length;
  const pending = group.members.filter((m) => m.state === 'offered').length;
  const reserved = group.status === 'reserved' || Boolean(group.reservationRef);
  const canceled = group.status === 'canceled';
  const bookingUrl = group.bookingUrl || venue?.bookingUrl;

  return (
    <div className={s.card} id={`group-${group.id}`}>
      <div className={s.cardHead}>
        <h3 className={s.h3}>{group.alias || `Group ${group.id}`}</h3>
        <span className={s.btnRow}>
          <Badge tone={canceled ? 'danger' : reserved ? 'ok' : 'warn'}>{group.status}</Badge>
          <Badge tone={accepted >= minTable ? 'ok' : 'warn'}>
            {accepted} accepted / {group.members.length}
          </Badge>
          {pending > 0 && <Badge tone="warn">{pending} pending</Badge>}
        </span>
      </div>
      <dl className={s.kv}>
        <dt>Venue</dt>
        <dd>{venue ? `${venue.name}, ${venue.address}` : 'Unknown venue'}</dd>
        <dt>Time</dt>
        <dd>{slot ? <Time iso={slot.startsAt} tz={tz} /> : 'Unknown slot'}</dd>
        <dt>Reservation</dt>
        <dd>
          {group.reservationRef ? (
            <>
              <span className={s.mono}>{group.reservationRef}</span>, {group.capacity} seats confirmed
            </>
          ) : (
            'Not booked'
          )}
        </dd>
        {venue && (
          <>
            <dt>Cancellation terms</dt>
            <dd>{venue.cancellationTerms || 'Not recorded'}</dd>
          </>
        )}
      </dl>

      <div className={s.tableWrap} style={{ marginTop: 14 }}>
        <table className={s.table}>
          <caption>Members</caption>
          <thead>
            <tr>
              <th scope="col">Ref</th>
              <th scope="col">State</th>
              <th scope="col">Offer expires</th>
            </tr>
          </thead>
          <tbody>
            {group.members.map((m) => (
              <tr key={m.ref}>
                <td className={s.mono}>{m.ref}</td>
                <td>
                  <Badge tone={MEMBER_TONE[m.state] || 'neutral'}>{m.state}</Badge>
                </td>
                <td className={s.small}>{m.state === 'offered' ? <Time iso={m.offerExpiresAt} tz={tz} /> : 'n/a'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!canceled && (
        <div className={s.stack} style={{ marginTop: 18 }}>
          <h4 className={s.h3}>Reservation gate</h4>
          {accepted < minTable && (
            <div className={s.warnBox}>
              {accepted} of the {minTable} minimum have accepted. Do not book yet. If the deadline passes short, cancel this table or ask guests to opt in to
              an alternative.
            </div>
          )}
          {venue && !venue.separateChecks && (
            <div className={s.warnBox}>
              Separate checks are not confirmed for this venue. Agree the payment arrangement with the restaurant and tell guests before they commit, or get a
              fresh RSVP.
            </div>
          )}
          {venue && !venue.noDeposit && <div className={s.warnBox}>This venue has a deposit or minimum. V1 takes on no financial guarantees.</div>}
          <div className={s.btnRow}>
            {bookingUrl ? (
              <a className={`${s.btn} ${s.btnPrimary}`} href={bookingUrl} target="_blank" rel="noopener noreferrer">
                Open booking page
              </a>
            ) : (
              <span className={s.small}>No booking link on the venue. Book directly with the restaurant.</span>
            )}
          </div>
          {group.openTableNote && <CopyNote id={`note-${group.id}`} text={group.openTableNote} />}
          <ReserveForm group={group} accepted={accepted} venue={venue} />

          <details>
            <summary className={s.label} style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>
              Material change or cancel
            </summary>
            <div className={s.stack} style={{ marginTop: 12 }}>
              <AdminActionForm
                action="group.materialChange"
                variant="danger"
                submitLabel="Ask for fresh RSVPs"
                confirm="Send this change to the group and reset their RSVPs?"
                doneText="Guests asked to RSVP again."
                toArgs={(fd) => {
                  const summary = String(fd.get('summary') || '').trim();
                  return summary ? { groupId: group.id, summary } : 'Describe what changed.';
                }}
              >
                <div className={s.field}>
                  <label className={s.label} htmlFor={`mc-${group.id}`}>
                    What changed (venue, time or cost), in a sentence guests will read
                  </label>
                  <textarea id={`mc-${group.id}`} name="summary" rows={2} maxLength={280} />
                </div>
              </AdminActionForm>
              <AdminAction
                action="group.cancel"
                args={{ groupId: group.id }}
                label="Cancel this table"
                variant="danger"
                confirm="Cancel this table? Every member is told it is off. Cancel the restaurant booking yourself."
                doneText="Table canceled."
              />
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

export default function AdminGroups({ groups, venues, slots, tz, minTable }) {
  if (groups.length === 0) return <p className={s.p}>No approved groups yet.</p>;
  return (
    <div>
      {groups.map((g) => (
        <GroupCard
          key={g.id}
          group={g}
          venue={venues.find((v) => v.id === g.venueId)}
          slot={slots.find((sl) => sl.id === g.slotId)}
          tz={tz}
          minTable={minTable}
        />
      ))}
    </div>
  );
}
