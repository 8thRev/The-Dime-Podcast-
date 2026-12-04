// /dinner/admin/events/<id>: the exception-first event dashboard (#119).
// Alerts that need a human come first; every section below is reachable from
// the jump bar. Registrations show references only; contacts come through
// the logged reveal. Private page rules: see docs/table-for-six.md.

import Link from 'next/link';
import AdminShell, { AdminTitleBar, AdminSignedOut } from '@/src/components/dinner/AdminShell';
import { AdminContext } from '@/src/components/dinner/AdminAction';
import AdminEventSettings from '@/src/components/dinner/AdminEventSettings';
import AdminVenues from '@/src/components/dinner/AdminVenues';
import AdminRegistrations from '@/src/components/dinner/AdminRegistrations';
import AdminMatching from '@/src/components/dinner/AdminMatching';
import AdminGroups from '@/src/components/dinner/AdminGroups';
import { AdminAlerts, AdminJobs, AdminAttendance, AdminMinutes } from '@/src/components/dinner/AdminOps';
import { AdminStatusBadge } from '@/src/components/dinner/AdminBadges';
import { adminPageProps } from '@/src/components/dinner/AdminServer';
import { getAdminEvent } from '@/lib/dinner/service';
import s from '@/src/components/dinner/Admin.module.css';

export async function getServerSideProps(ctx) {
  return adminPageProps(ctx, async () => {
    const data = await getAdminEvent(String(ctx.params.id));
    return data ? { data } : { notFound: true };
  });
}

function Section({ id, title, meta, children }) {
  return (
    <section className={s.section} id={id} aria-labelledby={`${id}-h`}>
      <div className={s.sectionHead}>
        <h2 className={s.h2} id={`${id}-h`}>
          {title}
        </h2>
        {meta && <span className="meta">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

export default function DinnerAdminEvent({ signedIn, csrf, mailMode, data }) {
  if (!signedIn) return <AdminSignedOut />;

  const { event, venues = [], registrations = [], draft = null, groups = [], jobs = [], alerts = [], adminMinutes = 0 } = data;
  const tz = event.timezone;
  const slots = event.slots || [];
  const failedJobs = jobs.filter((j) => j.status === 'failed').length;
  const offered = groups.reduce((n, g) => n + g.members.filter((m) => m.state === 'offered').length, 0);

  const nav = [
    ['alerts', 'Alerts', alerts.length],
    ['settings', 'Event and schedule'],
    ['venues', 'Venues'],
    ['registrations', 'Registrations'],
    ['matching', 'Matching'],
    ['groups', 'Groups'],
    ['jobs', 'Jobs and mail', failedJobs],
    ['attendance', 'Attendance'],
    ['minutes', 'Admin minutes'],
  ];

  return (
    <AdminContext.Provider value={{ csrf, eventId: event.id, timezone: tz }}>
      <AdminShell title={event.name}>
        <div className="wrap">
          <AdminTitleBar
            title={event.name}
            mailMode={mailMode}
            back={{ href: '/dinner/admin', label: 'All events' }}
            meta={
              <>
                {event.city} · {event.dinnerDate} · {tz} · <AdminStatusBadge status={event.status} paused={event.paused} />
              </>
            }
            actions={
              <Link className={`${s.btn} ${s.btnSmall}`} href={`/dinner/admin/events/${encodeURIComponent(event.id)}/metrics`}>
                Pilot metrics
              </Link>
            }
          />
          <nav className={s.jump} aria-label="Dashboard sections">
            <ul className={s.jumpList}>
              {nav.map(([id, label, count]) => (
                <li key={id}>
                  <a href={`#${id}`}>
                    {label}
                    {count > 0 && (
                      <span className={s.jumpCount}>
                        {count}
                        <span className={s.srOnly}> need action</span>
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <Section id="alerts" title="Needs action" meta={alerts.length ? `${alerts.length} open` : 'All clear'}>
            <AdminAlerts alerts={alerts} tz={tz} />
          </Section>

          <Section id="settings" title="Event and schedule" meta={`Times in ${tz}`}>
            <AdminEventSettings event={event} />
          </Section>

          <Section id="venues" title="Venues" meta={`${venues.filter((v) => v.active).length} active`}>
            <AdminVenues venues={venues} slots={slots} />
          </Section>

          <Section id="registrations" title="Registrations" meta={`${registrations.length} total`}>
            <AdminRegistrations registrations={registrations} groups={groups} tz={tz} />
          </Section>

          <Section id="matching" title="Matching" meta={groups.length ? 'Approved' : draft ? 'Draft ready' : 'No draft'}>
            <AdminMatching draft={draft} groups={groups} venues={venues} slots={slots} event={event} />
          </Section>

          <Section id="groups" title="Groups and reservations" meta={offered ? `${offered} offers pending` : `${groups.length} groups`}>
            <AdminGroups groups={groups} venues={venues} slots={slots} tz={tz} minTable={event.minTable} />
          </Section>

          <Section id="jobs" title="Jobs and outbox" meta={`${jobs.length} jobs`}>
            <AdminJobs jobs={jobs} tz={tz} mailMode={mailMode} />
          </Section>

          <Section id="attendance" title="Attendance">
            <AdminAttendance registrations={registrations} groups={groups} />
          </Section>

          <Section id="minutes" title="Admin minutes">
            <AdminMinutes minutes={adminMinutes} />
          </Section>
        </div>
      </AdminShell>
    </AdminContext.Provider>
  );
}
