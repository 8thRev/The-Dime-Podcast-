// /dinner/<event>: one dinner, and the "Save me a seat" form while it is
// open. A closed event keeps its page (people arrive from old links) but
// shows no form. Draft and unknown events 404, as does everything while
// DINNER_ENABLED is unset.

import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import EventFacts from '@/src/components/dinner/EventFacts';
import StatusPill from '@/src/components/dinner/StatusPill';
import SignupForm from '@/src/components/dinner/SignupForm';
import { formatDinnerDate, formatDateTime, formatTime } from '@/src/components/dinner/format';
import { isDinnerEnabled, getPublicEvent } from '@/lib/dinner/service';

export async function getServerSideProps({ params }) {
  if (!isDinnerEnabled()) return { notFound: true };
  const event = await getPublicEvent(String(params.eventSlug || ''));
  if (!event) return { notFound: true };
  return { props: { event } };
}

export default function DinnerEvent({ event }) {
  const open = event.status === 'open';
  const tz = event.timezone;
  const times = event.slots.map((s) => formatTime(s.startsAt, tz)).join(', ');

  return (
    <DinnerShell
      title={`Table for Six at ${event.conference}`}
      description={`Dinner with people from the cannabis industry during ${event.conference} in ${event.city}. Randomly matched, no host, no pitch, everyone pays their own way.`}
      path={`/dinner/${event.slug}`}
    >
      <section className="band">
        <div className="wrap page-head">
          <Link href="/dinner" className="back-link">
            ← Table for Six
          </Link>
          <span className="eyebrow eyebrow--accent">{event.conference}</span>
          <h1 className="page-title page-title--article">{event.name}</h1>
          <p className="lede">
            Six to eight people from the industry, randomly matched. Tell us when you are free and what you like to eat. We
            will figure out the rest.
          </p>
          <div className="dn-row-status">
            {open ? <StatusPill tone="open">Signups open</StatusPill> : <StatusPill>Signups closed</StatusPill>}
          </div>
          <EventFacts
            className="dn-facts--hero"
            items={[
              ['Where', event.city],
              ['Night', formatDinnerDate(event.dinnerDate)],
              ['Start times', times],
              [open ? 'Signups close' : 'Signups closed', formatDateTime(event.registrationClosesAt, tz)],
              ['Tables', event.seatsNote],
            ]}
          />
        </div>
      </section>

      {open ? (
        <section className="band" aria-labelledby="dn-form-h">
          <div className="wrap page-body dn-form-grid">
            <div>
              <h2 id="dn-form-h" className="page-title page-title--article dn-form-title">
                Save me a seat.
              </h2>
              <p className="dn-body">
                Takes about two minutes. Signing up is not a commitment: you see the restaurant, the time and an
                anonymous card for each guest before you decide anything.
              </p>
              <SignupForm event={event} />
            </div>
            <aside className="dn-aside">
              <div className="card-panel">
                <h2 className="section-label">What happens next</h2>
                <ol className="dn-mini-steps">
                  <li>We email you a link to confirm your address.</li>
                  <li>Signups close {formatDateTime(event.registrationClosesAt, tz)}.</li>
                  <li>Shortly after, we send a private link: look who&apos;s coming to dinner.</li>
                  <li>You say count me in, or not this time.</li>
                </ol>
                <p className="meta">
                  Everyone pays their own way. No host, no pitch, leave whenever. 21 and over.{' '}
                  <Link href="/dinner/privacy">Privacy</Link>
                </p>
              </div>
            </aside>
          </div>
        </section>
      ) : (
        <section className="band">
          <div className="wrap wrap--prose page-body">
            <h2 className="section-label">Signups are closed</h2>
            <p className="dn-body">
              The tables for this one are set. If you signed up, everything from here comes by email, so keep an eye
              on your inbox.
            </p>
            <p className="dn-body">
              Questions? Email <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a>.{' '}
              <Link href="/dinner">See other dinners</Link>
            </p>
          </div>
        </section>
      )}
    </DinnerShell>
  );
}
