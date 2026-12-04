// /dinner/offer/<token>: "Look who's coming to dinner." The signature moment
// of the pilot (issue #119, step 3).
//
// Anonymous cards, in the order the server sends them, labelled Guest 1..n.
// No ranking, no scores, no "best match": the point is curiosity, not a
// shortlist. Nothing here is invented: a card shows only what that guest
// approved, and the copy never promises who will actually come.
//
// Count me in / Not this time are POSTs to /api/dinner/rsvp. The route is
// capacity safe and idempotent; this page just reports what it says.

import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import TokenState from '@/src/components/dinner/TokenState';
import GuestCard from '@/src/components/dinner/GuestCard';
import EventFacts from '@/src/components/dinner/EventFacts';
import StatusPill from '@/src/components/dinner/StatusPill';
import Countdown from '@/src/components/dinner/Countdown';
import usePost, { failureText } from '@/src/components/dinner/usePost';
import { formatDay, formatTime, money } from '@/src/components/dinner/format';
import { CUISINES, labelOf } from '@/lib/dinner/options';
import { tokenPageProps } from '@/src/components/dinner/tokenView';

export const getServerSideProps = (ctx) => tokenPageProps(ctx, 'offer', { gated: true });

const HEADLINES = {
  offered: 'Look who’s coming to dinner.',
  accepted: 'You’re in.',
  declined: 'Not this time. No problem.',
  expired: 'This offer has closed.',
  withdrawn: 'This table is off.',
};

function OfferBody({ offer, event, token, onUpdate }) {
  const router = useRouter();
  const [post, req] = usePost('/api/dinner/rsvp');
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [conflict, setConflict] = useState('');
  const tz = event.timezone;
  const open = offer.status === 'offered';

  async function respond(response) {
    setConflict('');
    const r = await post({ token, response });
    if (r.ok && r.data.offer) {
      setConfirmDecline(false);
      onUpdate(r.data.offer);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (r.code === 409) {
      setConflict(
        r.data.error ||
          (response === 'accept'
            ? 'That seat is no longer available. The deadline may have passed or the table filled up.'
            : 'This offer can no longer be changed.')
      );
      // Re-read the offer so the page shows its real state.
      router.replace(router.asPath, undefined, { scroll: false });
    }
  }

  const cuisine = labelOf(CUISINES, offer.venue.cuisine) || offer.venue.cuisine;
  const cost =
    offer.estimatedCost && Number.isFinite(offer.estimatedCost.low)
      ? `${money(offer.estimatedCost.low)} to ${money(offer.estimatedCost.high)} per person, tax and tip included, drinks extra`
      : null;

  return (
    <>
      <section className="band">
        <div className="wrap page-head">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          <h1 className="page-title page-title--article">{HEADLINES[offer.status] || HEADLINES.offered}</h1>
          <div className="dn-row-status">
            {offer.reservation === 'reserved' ? (
              <StatusPill tone="open">Table reserved</StatusPill>
            ) : (
              <StatusPill tone="pending">Reservation pending</StatusPill>
            )}
            {offer.status === 'accepted' && <StatusPill tone="open">You said yes</StatusPill>}
          </div>
          {offer.status === 'offered' && (
            <p className="lede">
              {offer.guestCount} seats at this table, yours included. Here is what everyone chose to share. Names
              come at dinner.
            </p>
          )}
          {offer.status === 'accepted' && (
            <p className="lede">
              Your seat is held. Once everyone has answered, we book the table for the real headcount and send your
              plans: the address and the name the table is under. Nothing to do until then.
            </p>
          )}
          {offer.status === 'declined' && (
            <p className="lede">Thanks for telling us. Your seat goes to someone else, and you are not on the hook for anything.</p>
          )}
          {offer.status === 'expired' && (
            <p className="lede">The deadline to answer passed, so the seat went back into the pool. Hope we catch you at the next one.</p>
          )}
          {offer.status === 'withdrawn' && (
            <p className="lede">
              The table could not go ahead as planned. Sorry about that. If there is another option, it will come in a
              separate email.
            </p>
          )}
          {offer.material?.changed && open && (
            <div className="dn-notice" role="note">
              <strong>Something changed.</strong> {offer.material.summary || 'The restaurant, time or cost is different from before.'}{' '}
              Since it is a real change, we need a fresh answer from you.
            </div>
          )}
        </div>
      </section>

      {(open || offer.status === 'accepted') && (
        <>
          <section className="band" aria-labelledby="dn-guests-h">
            <div className="wrap page-body">
              <h2 id="dn-guests-h" className="section-label">
                At the table
              </h2>
              <ul className="dn-guests" aria-label={`${offer.guests.length} guests`}>
                {offer.guests.map((g) => (
                  <li key={g.label}>
                    <GuestCard {...g} />
                  </li>
                ))}
              </ul>
              <p className="meta dn-gap">
                Cards are in no particular order. The group may change before dinner if someone drops out or a seat
                opens up, and nobody is guaranteed to show, including us.
              </p>
            </div>
          </section>

          <section className="band" aria-labelledby="dn-where-h">
            <div className="wrap page-body grid-2">
              <div>
                <h2 id="dn-where-h" className="section-label">
                  Where and when
                </h2>
                <p className="dn-venue">{offer.venue.name}</p>
                <EventFacts
                  items={[
                    ['When', `${formatDay(offer.startsAt, tz)}, ${formatTime(offer.startsAt, tz)}`],
                    ['Food', cuisine],
                    [
                      'Address',
                      offer.venue.address && (
                        <>
                          {offer.venue.address}
                          {offer.venue.mapUrl && (
                            <>
                              <br />
                              <a href={offer.venue.mapUrl} target="_blank" rel="noopener noreferrer">
                                Open in maps
                              </a>
                            </>
                          )}
                        </>
                      ),
                    ],
                    [
                      'Menu',
                      offer.venue.menuUrl && (
                        <a href={offer.venue.menuUrl} target="_blank" rel="noopener noreferrer">
                          See the menu
                        </a>
                      ),
                    ],
                    ['Rough cost', cost],
                  ]}
                />
              </div>
              <div>
                <h2 className="section-label">The deal</h2>
                <ul className="dn-expect">
                  <li>
                    <strong>Everyone pays their own way.</strong> Separate checks.
                  </li>
                  <li>
                    <strong>No host, no pitch.</strong> It is just dinner.
                  </li>
                  <li>
                    <strong>Leave whenever.</strong> One drink or the whole night.
                  </li>
                  <li>
                    <strong>{offer.reservation === 'reserved' ? 'The table is booked.' : 'Not booked yet.'}</strong>{' '}
                    {offer.reservation === 'reserved'
                      ? 'The restaurant has confirmed it.'
                      : 'We book once we know the headcount, and only call it reserved when the restaurant confirms.'}
                  </li>
                </ul>
              </div>
            </div>
          </section>
        </>
      )}

      {open && (
        <section className="band" aria-labelledby="dn-rsvp-h">
          <div className="wrap wrap--prose page-body">
            <h2 id="dn-rsvp-h" className="section-label">
              Your answer
            </h2>
            <Countdown iso={offer.rsvpDeadline} timeZone={tz} closedText="The deadline has passed." />
            <p className="dn-body">
              Saying yes means you plan to be there. It is not a payment, and you can still cancel later if something
              comes up.
            </p>
            {!confirmDecline ? (
              <div className="dn-actions">
                <button type="button" className="btn-teal dn-btn" onClick={() => respond('accept')} disabled={req.status === 'sending'}>
                  {req.status === 'sending' ? 'Sending…' : 'Count me in'}
                </button>
                <button type="button" className="btn-ghost dn-btn" onClick={() => setConfirmDecline(true)} disabled={req.status === 'sending'}>
                  Not this time
                </button>
              </div>
            ) : (
              <div className="dn-confirm" role="group" aria-labelledby="dn-decline-q">
                <p id="dn-decline-q" className="dn-body">
                  <strong>Pass on this one?</strong> Your seat goes to someone else.
                </p>
                <div className="dn-actions">
                  <button type="button" className="btn-teal dn-btn" onClick={() => respond('decline')} disabled={req.status === 'sending'}>
                    Yes, not this time
                  </button>
                  <button type="button" className="btn-ghost dn-btn" onClick={() => setConfirmDecline(false)}>
                    Keep my seat
                  </button>
                </div>
              </div>
            )}
            <div aria-live="assertive" className="dn-status">
              {conflict && <p className="dn-error">{conflict}</p>}
              {req.status === 'error' && req.code !== 409 && (
                <p className="dn-error">{failureText(req.code, req.error, event.supportEmail)}</p>
              )}
            </div>
          </div>
        </section>
      )}

      <section>
        <div className="wrap wrap--prose page-body">
          <p className="meta">
            Questions? <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a> ·{' '}
            <Link href="/dinner/privacy">Privacy</Link>
          </p>
        </div>
      </section>
    </>
  );
}

export default function DinnerOffer({ view, token }) {
  const [offer, setOffer] = useState(view.state === 'ok' ? view.offer : null);
  // A server re-read (after a 409) arrives as new props.
  const [seen, setSeen] = useState(view);
  if (seen !== view) {
    setSeen(view);
    setOffer(view.state === 'ok' ? view.offer : null);
  }
  if (view.state !== 'ok' || !offer) return <TokenState view={view} />;
  return (
    <DinnerShell title="Look who's coming to dinner" isPrivate>
      <OfferBody offer={offer} event={view.event} token={token} onUpdate={setOffer} />
    </DinnerShell>
  );
}
