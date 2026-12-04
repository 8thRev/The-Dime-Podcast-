// /dinner/admin/events/<id>/metrics: the #120 pilot dashboard. Aggregate
// counts only, private, never published. Every rate is "n / d" with its
// unknown count; the continuation signal is a checklist, not a score.

import AdminShell, { AdminTitleBar, AdminSignedOut } from '@/src/components/dinner/AdminShell';
import { AdminContext } from '@/src/components/dinner/AdminAction';
import {
  FunnelBlock,
  FeedbackBlock,
  PerTableBlock,
  ExternalBlock,
  SignalChecklist,
  Observations,
  CsvButton,
} from '@/src/components/dinner/AdminMetrics';
import { adminPageProps } from '@/src/components/dinner/AdminServer';
import { getAdminEvent, getEventMetrics } from '@/lib/dinner/service';
import s from '@/src/components/dinner/Admin.module.css';

export async function getServerSideProps(ctx) {
  return adminPageProps(ctx, async () => {
    const id = String(ctx.params.id);
    const [admin, metrics] = await Promise.all([getAdminEvent(id), getEventMetrics(id)]);
    if (!admin || !metrics) return { notFound: true };
    // Only the event header is needed here; the rest of AdminEvent (refs,
    // jobs, groups) stays off this page.
    const { id: eventId, name, slug, city, dinnerDate, timezone, status } = admin.event;
    return { event: { id: eventId, name, slug, city, dinnerDate, timezone, status }, metrics };
  });
}

function Block({ id, title, meta, children }) {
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

export default function DinnerAdminMetrics({ signedIn, csrf, mailMode, event, metrics }) {
  if (!signedIn) return <AdminSignedOut />;

  const m = metrics;
  const small = m.external.confirmed < 10 || m.feedback.responses < 10;

  return (
    <AdminContext.Provider value={{ csrf, eventId: event.id, timezone: event.timezone }}>
      <AdminShell title={`${event.name}: pilot metrics`}>
        <div className="wrap">
          <AdminTitleBar
            title={`${event.name}: pilot metrics`}
            eyebrow="Table for Six pilot"
            mailMode={mailMode}
            back={{ href: `/dinner/admin/events/${encodeURIComponent(event.id)}`, label: 'Event dashboard' }}
            meta={`${event.city} · ${event.dinnerDate} · ${event.timezone}`}
            actions={<CsvButton metrics={m} eventSlug={event.slug} />}
          />
          <div className={small ? s.warnBox : s.callout} role="note">
            <strong>{small ? 'Small sample. ' : ''}</strong>
            These are directional counts from one evening, not market evidence. Unknown stays unknown: nonrespondents are not counted as satisfied and unreported
            guests are not counted as attending. If no-shows or food and timing problems show up, fix the logistics before reading anything into demand.
          </div>

          <Block id="signal" title="Continuation signal" meta="From #120">
            <SignalChecklist metrics={m} />
          </Block>

          <Block id="funnel" title="Funnel" meta="All guests">
            <FunnelBlock funnel={m.funnel} />
          </Block>

          <Block id="feedback" title="Feedback" meta="All respondents">
            <FeedbackBlock feedback={m.feedback} />
          </Block>

          <Block id="external" title="External guests only" meta="Organizer excluded">
            <p className={s.p}>The independent measure. The organizer&apos;s own seat and answers are left out of every number here.</p>
            <ExternalBlock external={m.external} unknownAttendance={m.funnel.unknown} />
          </Block>

          <Block id="tables" title="Per table" meta={`${m.perTable.length} ${m.perTable.length === 1 ? 'table' : 'tables'}`}>
            <PerTableBlock perTable={m.perTable} />
          </Block>

          <Block id="operator" title="Operator log" meta={`${m.adminMinutes} admin minutes logged`}>
            <Observations observations={m.observations} tz={event.timezone} />
          </Block>
        </div>
      </AdminShell>
    </AdminContext.Provider>
  );
}
