// /dinner/joined: "You're on the list." Shown right after a signup posts.
// It says the same thing whether the email was new or already registered,
// because the signup route does too (no enumeration). noindex: it is a step
// in a flow, not a page anyone should land on from search.

import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import { formatDateTime } from '@/src/components/dinner/format';
import { isDinnerEnabled, getPublicEvent } from '@/lib/dinner/service';

export async function getServerSideProps({ query }) {
  if (!isDinnerEnabled()) return { notFound: true };
  const slug = typeof query.event === 'string' ? query.event : '';
  const event = slug ? await getPublicEvent(slug) : null;
  return { props: { event: event || null } };
}

export default function DinnerJoined({ event }) {
  const tz = event?.timezone;
  return (
    <DinnerShell
      title="You're on the list"
      description="You signed up for Table for Six. Check your email to confirm your address."
      path="/dinner/joined"
      noindex
    >
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six{event ? `, ${event.conference}` : ''}</span>
          <h1 className="page-title page-title--article">You&apos;re on the list.</h1>
          <p className="lede">
            One more thing: check your email. We sent a link to confirm your address. If it is not there in a few
            minutes, look in spam or promotions.
          </p>

          <ol className="dn-steps dn-steps--compact">
            <li className="dn-steps-item">
              <span className="dn-steps-num" aria-hidden="true">01</span>
              <div>
                <h2 className="dn-steps-title">Confirming is not an RSVP</h2>
                <p className="dn-body">
                  It just tells us the address is yours. You are not committing to anything yet.
                </p>
              </div>
            </li>
            <li className="dn-steps-item">
              <span className="dn-steps-num" aria-hidden="true">02</span>
              <div>
                <h2 className="dn-steps-title">Then the reveal</h2>
                <p className="dn-body">
                  {event
                    ? `Signups close ${formatDateTime(event.registrationClosesAt, tz)}. Shortly after, we email you a private link: the restaurant, the time, the rough cost, and an anonymous card for everyone at your table.`
                    : 'When signups close, we email you a private link: the restaurant, the time, the rough cost, and an anonymous card for everyone at your table.'}
                </p>
              </div>
            </li>
            <li className="dn-steps-item">
              <span className="dn-steps-num" aria-hidden="true">03</span>
              <div>
                <h2 className="dn-steps-title">Then you decide</h2>
                <p className="dn-body">
                  Count me in, or not this time. If the times or numbers do not work out, we will tell you rather than
                  leave you guessing. We never force a table.
                </p>
              </div>
            </li>
          </ol>

          <h2 className="section-label dn-gap">Your details</h2>
          <p className="dn-body">
            Your name and email are only for our emails about this dinner. Tablemates see the card you approved and
            nothing else. We delete your details about 90 days after the dinner.{' '}
            <Link href="/dinner/privacy">Privacy notice</Link>
          </p>
          <p className="dn-body">
            Changed your mind or need to fix something? The confirmation email has a link to update your answers or
            take your name off the list.
            {event && (
              <>
                {' '}
                Or email <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a>.
              </>
            )}
          </p>
        </div>
      </section>
    </DinnerShell>
  );
}
