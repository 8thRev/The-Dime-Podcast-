// /dinner/admin: Table for Six operator console, event list (issue #119).
// Private: no-store, no-referrer, noindex,nofollow, no analytics (_app.js
// skips /dinner/admin via PRIVATE_DINNER_PATHS). No names or emails here.

import Link from 'next/link';
import { useRouter } from 'next/router';
import AdminShell, { AdminTitleBar, AdminSignedOut } from '@/src/components/dinner/AdminShell';
import AdminEventForm from '@/src/components/dinner/AdminEventForm';
import { AdminContext } from '@/src/components/dinner/AdminAction';
import { AdminStatusBadge } from '@/src/components/dinner/AdminBadges';
import { adminPageProps } from '@/src/components/dinner/AdminServer';
import { listAdminEvents } from '@/lib/dinner/service';
import s from '@/src/components/dinner/Admin.module.css';

export async function getServerSideProps(ctx) {
  return adminPageProps(ctx, async () => ({ events: (await listAdminEvents()) || [] }));
}

const COUNT_KEYS = [
  ['interested', 'Interested'],
  ['verified', 'Verified'],
  ['offered', 'Offered'],
  ['accepted', 'Accepted'],
  ['reserved', 'Reserved'],
];

export default function DinnerAdminHome({ signedIn, csrf, mailMode, events = [] }) {
  const router = useRouter();

  if (!signedIn) return <AdminSignedOut />;

  const onCreated = (data) => {
    const id = data.id || data.eventId || data.event?.id;
    if (id) router.push(`/dinner/admin/events/${encodeURIComponent(id)}`);
  };

  return (
    <AdminContext.Provider value={{ csrf, eventId: null, timezone: 'UTC' }}>
      <AdminShell title="Events">
        <div className="wrap">
          <AdminTitleBar title="Events" mailMode={mailMode} />
          <section className={s.section} aria-labelledby="events-h">
            <div className={s.sectionHead}>
              <h2 className={s.h2} id="events-h">
                All events
              </h2>
              <span className="meta">{events.length} total</span>
            </div>
            {events.length === 0 ? (
              <p className={s.p}>No events yet. Create a draft below; nothing is public until you publish it.</p>
            ) : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th scope="col">Event</th>
                      <th scope="col">Dinner</th>
                      <th scope="col">Status</th>
                      {COUNT_KEYS.map(([, label]) => (
                        <th scope="col" key={label} className={s.num}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((ev) => (
                      <tr key={ev.id}>
                        <td>
                          <Link href={`/dinner/admin/events/${encodeURIComponent(ev.id)}`}>{ev.name}</Link>
                          <div className={s.small}>
                            {ev.city} <span className={s.mono}>/dinner/{ev.slug}</span>
                          </div>
                        </td>
                        <td className={s.num}>{ev.dinnerDate || 'Not set'}</td>
                        <td>
                          <AdminStatusBadge status={ev.status} paused={ev.paused} />
                        </td>
                        {COUNT_KEYS.map(([key]) => (
                          <td key={key} className={s.num}>
                            {ev.counts?.[key] ?? 0}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={s.section} aria-labelledby="new-h">
            <div className={s.sectionHead}>
              <h2 className={s.h2} id="new-h">
                New event
              </h2>
              <span className="meta">Starts as a draft</span>
            </div>
            <div className={s.card}>
              <AdminEventForm compact onResult={onCreated} />
            </div>
          </section>
        </div>
      </AdminShell>
    </AdminContext.Provider>
  );
}
