// /dinner: the Table for Six landing page (issue #119).
// The hero copy is Option B from the issue as revised by the owner on
// 2026-12-04: the expo and afterparty lines split onto their own lines, the
// bar line rewritten to "you came to meet people", and six to eight seats
// with "we've all been there". Do not edit the wording without owner approval.
// 404s while DINNER_ENABLED is unset.

import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import StatusPill from '@/src/components/dinner/StatusPill';
import { formatDinnerDate, formatDateTime } from '@/src/components/dinner/format';
import { isDinnerEnabled, listPublicEvents } from '@/lib/dinner/service';

const STEPS = [
  ['Save me a seat', 'Tell us what part of the industry you are in, when you are free and what you like to spend. Two minutes, and it is not a commitment.'],
  ['We set the table', 'When signups close, we put together tables of six to eight at random from people whose times and budgets line up. Someone from The Dime may be at the table too, on the same terms as everyone else.'],
  ['Look who’s coming to dinner', 'You get a private link with the restaurant, the time, roughly what it costs, and an anonymous card for each guest. No names, just enough to get curious.'],
  ['Count me in', 'Say yes or no by the deadline. Once we know the headcount, we book the table.'],
  ['You’ve got dinner plans', 'We send the address and the name the table is under. You find out who everyone is when you sit down.'],
];

// Hero table, clockwise from the top. The last one renders as the open seat.
const SEATS = ['Retail', 'Investor', 'Brands', 'Media', 'Tech', 'You?'];

const EXPECTATIONS = [
  ['Everyone pays their own way', 'Separate checks. We tell you the rough all-in cost before you say yes.'],
  ['No host, no pitch', 'Nobody is running the table and nobody is selling. It is just dinner.'],
  ['Leave whenever', 'Stay for one drink or close the place down. Your call.'],
  ['21 and over', 'Every guest confirms it when they sign up.'],
  ['Nothing is booked until we say so', 'We only call it a reservation once the restaurant has confirmed it.'],
];

export async function getServerSideProps() {
  if (!isDinnerEnabled()) return { notFound: true };
  const events = await listPublicEvents();
  return { props: { events } };
}

function EventRow({ event }) {
  const open = event.status === 'open';
  return (
    <Link href={`/dinner/${event.slug}`} className="list-row">
      <div className="list-meta">
        <span className="num">{event.city}</span>
        <span>{formatDinnerDate(event.dinnerDate)}</span>
      </div>
      <div>
        <h3 className="list-title">{event.name}</h3>
        <p className="list-sub">{event.conference}</p>
        <p className="dn-row-status">
          {open ? (
            <StatusPill tone="open">Open until {formatDateTime(event.registrationClosesAt, event.timezone)}</StatusPill>
          ) : (
            <StatusPill>Signups closed</StatusPill>
          )}
        </p>
      </div>
    </Link>
  );
}

export default function DinnerHome({ events }) {
  const openEvents = events.filter((e) => e.status === 'open');
  const ctaHref = openEvents.length === 1 ? `/dinner/${openEvents[0].slug}` : '#dinners';
  const contact = events[0]?.supportEmail;

  return (
    <DinnerShell
      title="Table for Six: dinner at the conference"
      description="Six to eight people from the cannabis industry, randomly matched for dinner at the conference. No host, no pitch, everyone pays their own way."
      path="/dinner"
    >
      <section className="band">
        <div className="wrap page-head dn-hero">
          <div className="dn-hero-copy">
            <span className="eyebrow eyebrow--accent">Table for Six</span>
            <h1 className="page-title page-title--article">There&apos;s an awkward part of trade shows nobody talks about.</h1>
            <div className="dn-hero-body">
              <p>You can know hundreds of people in the industry and still have no dinner plans.</p>
              <p className="dn-hero-beats">
                <span>The expo ends.</span>
                <span>The afterparties are a few hours away.</span>
              </p>
              <p>
                You could sit at the bar alone or tag along to something else. But you came to meet people.
              </p>
              <p>
                Think about some of your favorite people in this industry. How many of those relationships started
                by chance?
              </p>
              <p>Sometimes the best connections happen when you&apos;re just sitting around bullshitting.</p>
              <p>
                We&apos;re making dinner a little easier. Six to eight people from the industry, randomly matched.
                We&apos;ll figure out the rest, because we&apos;ve all been there.
              </p>
            </div>
            <div className="dn-cta-row">
              <a href={ctaHref} className="btn-teal dn-btn">
                Save me a seat.
              </a>
            </div>
          </div>
          <aside className="dn-table" aria-label="The short version">
            {/* Seats are illustrative, not real guests: the same anonymous
                segment cards the offer page shows, with one open seat. */}
            <div className="dn-table-top">
              <p className="dn-table-tagline">
                <span>Six seats.</span> <span>One industry.</span> <span>No agenda.</span>
              </p>
              <p className="dn-table-note">A pilot from The Dime</p>
            </div>
            {SEATS.map((seat, i) => (
              <span
                key={seat}
                className={`dn-seat${i === SEATS.length - 1 ? ' dn-seat--open' : ''}`}
                style={{ '--a': `${-90 + i * 60}deg` }}
                aria-hidden="true"
              >
                {seat}
              </span>
            ))}
          </aside>
        </div>
      </section>

      <section className="band" id="dinners" aria-labelledby="dn-dinners-h">
        <div className="wrap page-body">
          <h2 id="dn-dinners-h" className="section-label">
            Dinners
          </h2>
          {events.length === 0 ? (
            <div className="dn-empty">
              <p className="dn-empty-title">No dinners open right now.</p>
              <p className="dn-body">
                We are starting with one evening at one show. When the next one opens, it will be listed here.
              </p>
            </div>
          ) : (
            <div>
              {events.map((e) => (
                <EventRow key={e.slug} event={e} />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="band" aria-labelledby="dn-how-h">
        <div className="wrap page-body">
          <h2 id="dn-how-h" className="section-label">
            How it works
          </h2>
          <ol className="dn-steps">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="dn-steps-item">
                <span className="dn-steps-num" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="dn-steps-title">{title}</h3>
                  <p className="dn-body">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="band" aria-labelledby="dn-expect-h">
        <div className="wrap page-body grid-2">
          <div>
            <h2 id="dn-expect-h" className="section-label">
              What to expect
            </h2>
            <ul className="dn-expect">
              {EXPECTATIONS.map(([title, body]) => (
                <li key={title}>
                  <strong>{title}.</strong> {body}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="section-label">Your details</h2>
            <p className="dn-body">
              Your name and email stay with us. Tablemates see a card with your part of the industry and only what
              you choose to add. We email you about this dinner and nothing else, and delete your details about 90
              days after.
            </p>
            <p className="dn-body">
              <Link href="/dinner/privacy">Read the privacy notice</Link>
              {contact && (
                <>
                  {' '}
                  or email <a href={`mailto:${contact}`}>{contact}</a> with questions.
                </>
              )}
            </p>
          </div>
        </div>
      </section>
    </DinnerShell>
  );
}
