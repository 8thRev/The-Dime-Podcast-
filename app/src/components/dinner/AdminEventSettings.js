// src/components/dinner/AdminEventSettings.js
// Event lifecycle controls and the full settings form. Every state change
// asks for an inline confirmation first: publishing makes the signup page
// live, and cancel notifies every guest.

import AdminAction from './AdminAction';
import AdminEventForm from './AdminEventForm';
import { AdminStatusBadge } from './AdminBadges';
import { Time, zoneName } from './AdminTime';
import s from './Admin.module.css';

const SCHEDULE_LABELS = [
  ['registrationClosesAt', 'Registration closes'],
  ['releaseAt', 'Offers release'],
  ['rsvpReminderAt', 'RSVP reminder'],
  ['rsvpDeadline', 'RSVP deadline'],
  ['reservationDeadline', 'Reservation gate'],
  ['feedbackAt', 'Feedback email'],
];

export default function AdminEventSettings({ event }) {
  const tz = event.timezone;
  const sched = event.schedule || {};
  const ended = event.status === 'canceled' || event.status === 'completed';

  return (
    <div className={s.stack}>
      <div className={s.card}>
        <div className={s.cardHead}>
          <h3 className={s.h3}>Status</h3>
          <AdminStatusBadge status={event.status} paused={event.paused} />
        </div>
        <p className={s.p}>
          Event timezone: <strong>{tz}</strong> ({zoneName(tz)}). Every time on this page is in that zone.
        </p>
        <div className={s.btnRow}>
          {event.status === 'draft' && (
            <AdminAction action="event.publish" label="Publish" variant="primary" confirm={`Make the signup page live at /dinner/${event.slug}?`} doneText="Published." />
          )}
          {event.status === 'open' && (
            <AdminAction action="event.close" label="Close registration" confirm="Close registration now, before the scheduled time?" doneText="Closed." />
          )}
          {!ended && !event.paused && (
            <AdminAction action="event.pause" label="Pause automation" confirm="Pause every scheduled job for this event? Nothing sends until you resume." doneText="Paused." />
          )}
          {!ended && event.paused && <AdminAction action="event.resume" label="Resume automation" variant="primary" confirm="Resume scheduled jobs? Anything overdue runs on the next tick." doneText="Resumed." />}
          {!ended && (
            <AdminAction action="event.cancel" label="Cancel event" variant="danger" confirm="Cancel this event? Every registered guest is told it is off. This cannot be undone." doneText="Canceled." />
          )}
        </div>
      </div>

      <div className={s.card}>
        <h3 className={s.h3}>Schedule at a glance</h3>
        <dl className={s.kv}>
          {[
            ...SCHEDULE_LABELS.map(([key, label]) => [label, <Time key={key} iso={sched[key]} tz={tz} />]),
            ['Waitlist offer window', sched.waitlistOfferHours == null ? 'Not set' : `${sched.waitlistOfferHours} hours`],
            ['Day-of reminder', sched.dayOfReminderMinutes == null ? 'Not set' : `${sched.dayOfReminderMinutes} minutes before`],
            [
              'Dinner slots',
              (event.slots || []).length === 0
                ? 'None'
                : event.slots.map((sl) => (
                    <div key={sl.id}>
                      {sl.label}: <Time iso={sl.startsAt} tz={tz} />
                    </div>
                  )),
            ],
          ].map(([label, value]) => (
            <div key={label} style={{ display: 'contents' }}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <details className={s.card}>
        <summary className={s.h3} style={{ cursor: 'pointer', marginBottom: 0 }}>
          Edit event settings and schedule
        </summary>
        <div style={{ marginTop: 16 }}>
          <AdminEventForm event={event} />
        </div>
      </details>

      <div className={s.card}>
        <h3 className={s.h3}>Retention</h3>
        <p className={s.p}>
          Deletes this event&apos;s guest records under the retention policy. Aggregate counts stay; separately consented opt-ins are kept only as the policy
          says.
        </p>
        <AdminAction action="data.purge" label="Purge guest data" variant="danger" confirm="Permanently delete this event's guest data? This cannot be undone." doneText="Purged." />
      </div>
    </div>
  );
}
