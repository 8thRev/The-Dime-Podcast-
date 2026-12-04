// /dinner/plans/<token>: "You've got dinner plans." Sent once the table is
// actually reserved (issue #119, step 6). Address, arrival instructions, the
// name the table is under, the ground rules, add to calendar, and a cancel
// button behind a confirm step.
//
// Not behind DINNER_ENABLED: the rollback rule in docs/table-for-six.md keeps
// cancel links working for people who already have plans.

import { useState } from 'react';
import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import TokenState from '@/src/components/dinner/TokenState';
import EventFacts from '@/src/components/dinner/EventFacts';
import StatusPill from '@/src/components/dinner/StatusPill';
import usePost, { failureText } from '@/src/components/dinner/usePost';
import { buildIcs, downloadIcs } from '@/src/components/dinner/calendar';
import { formatDay, formatTime } from '@/src/components/dinner/format';
import { tokenPageProps } from '@/src/components/dinner/tokenView';

export const getServerSideProps = (ctx) => tokenPageProps(ctx, 'plans', { gated: false });

function PlansBody({ plans, event, token, onUpdate }) {
  const [post, req] = usePost('/api/dinner/cancel');
  const [confirming, setConfirming] = useState(false);
  const tz = event.timezone;
  const when = `${formatDay(plans.startsAt, tz)}, ${formatTime(plans.startsAt, tz)}`;

  async function cancel() {
    const r = await post({ token });
    if (r.ok && r.data.plans) {
      setConfirming(false);
      onUpdate(r.data.plans);
    }
  }

  function addToCalendar() {
    downloadIcs(
      buildIcs({
        startsAt: plans.startsAt,
        title: `Table for Six: dinner at ${plans.venue.name}`,
        location: plans.venue.address,
        description: [
          `Ask for the table under ${plans.reservationAlias}.`,
          plans.arrival,
          'Everyone pays their own way. No host, no pitch, leave whenever.',
        ]
          .filter(Boolean)
          .join('\n\n'),
      })
    );
  }

  if (plans.status === 'canceled') {
    return (
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          <h1 className="page-title page-title--article">You&apos;re off the table.</h1>
          <p className="lede">
            Thanks for letting us know. We will update the headcount with the restaurant. Nothing else to do.
          </p>
          <p className="meta dn-gap">
            Questions? <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a>
          </p>
        </div>
      </section>
    );
  }

  if (plans.status === 'event-canceled') {
    return (
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          <h1 className="page-title page-title--article">This dinner is off.</h1>
          <p className="lede">
            Sorry, the table could not go ahead. You do not need to do anything. If you put it in your calendar, you
            can take it out.
          </p>
          <p className="meta dn-gap">
            Questions? <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a>
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="band">
        <div className="wrap page-head">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          <h1 className="page-title page-title--article">You&apos;ve got dinner plans.</h1>
          <div className="dn-row-status">
            <StatusPill tone="open">Table reserved</StatusPill>
          </div>
          <p className="lede">
            {when} at {plans.venue.name}. Ask for the table under <strong>{plans.reservationAlias}</strong>.
          </p>
          <div className="dn-actions">
            <button type="button" className="btn-teal dn-btn" onClick={addToCalendar}>
              Add to calendar
            </button>
            {plans.venue.mapUrl && (
              <a className="btn-ghost dn-btn" href={plans.venue.mapUrl} target="_blank" rel="noopener noreferrer">
                Open in maps
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap page-body grid-2">
          <div>
            <h2 className="section-label">The details</h2>
            <EventFacts
              items={[
                ['When', when],
                ['Where', plans.venue.name],
                ['Address', plans.venue.address],
                ['Table name', plans.reservationAlias],
                ['Table note', plans.tableNote],
                ['Seats', plans.guestCount ? `${plans.guestCount}, yours included` : null],
                [
                  'Menu',
                  plans.venue.menuUrl && (
                    <a href={plans.venue.menuUrl} target="_blank" rel="noopener noreferrer">
                      See the menu
                    </a>
                  ),
                ],
              ]}
            />
            {plans.arrival && (
              <>
                <h2 className="section-label dn-gap">Getting there</h2>
                <p className="dn-body dn-prewrap">{plans.arrival}</p>
              </>
            )}
          </div>
          <div>
            <h2 className="section-label">The deal</h2>
            <ul className="dn-expect">
              <li>
                <strong>Everyone pays their own way.</strong> Ask for your own check.
              </li>
              <li>
                <strong>No host, no pitch.</strong> Nobody is running the table and nobody is selling.
              </li>
              <li>
                <strong>Leave whenever.</strong> One drink or the whole night.
              </li>
              <li>
                <strong>Names happen at the table.</strong> That is half the fun.
              </li>
            </ul>
            <p className="meta">The group can still shift a little if someone cancels. We will not ask you to reconfirm.</p>
          </div>
        </div>
      </section>

      {plans.canCancel && (
        <section className="band" aria-labelledby="dn-cancel-h">
          <div className="wrap wrap--prose page-body">
            <h2 id="dn-cancel-h" className="section-label">
              Can&apos;t make it?
            </h2>
            <p className="dn-body">
              It happens. Letting us know frees the seat and keeps the headcount honest with the restaurant.
            </p>
            {!confirming ? (
              <div className="dn-actions">
                <button type="button" className="btn-ghost dn-btn" onClick={() => setConfirming(true)}>
                  Cancel my seat
                </button>
              </div>
            ) : (
              <div className="dn-confirm" role="group" aria-labelledby="dn-cancel-q">
                <p id="dn-cancel-q" className="dn-body">
                  <strong>Give up your seat?</strong> This cannot be undone from here.
                </p>
                <div className="dn-actions">
                  <button type="button" className="btn-teal dn-btn" onClick={cancel} disabled={req.status === 'sending'}>
                    {req.status === 'sending' ? 'Canceling…' : 'Yes, cancel my seat'}
                  </button>
                  <button type="button" className="btn-ghost dn-btn" onClick={() => setConfirming(false)}>
                    Keep my seat
                  </button>
                </div>
              </div>
            )}
            <div aria-live="assertive" className="dn-status">
              {req.status === 'error' && (
                <p className="dn-error">
                  {req.code === 409
                    ? req.error || 'This seat can no longer be canceled online. Email us and we will handle it.'
                    : failureText(req.code, req.error, event.supportEmail)}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <section>
        <div className="wrap wrap--prose page-body">
          <p className="meta">
            Running late or something changed? <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a> ·{' '}
            <Link href="/dinner/privacy">Privacy</Link>
          </p>
        </div>
      </section>
    </>
  );
}

export default function DinnerPlans({ view, token }) {
  const [plans, setPlans] = useState(view.state === 'ok' ? view.plans : null);
  if (view.state !== 'ok' || !plans) return <TokenState view={view} />;
  return (
    <DinnerShell title="You've got dinner plans" isPrivate>
      <PlansBody plans={plans} event={view.event} token={token} onUpdate={setPlans} />
    </DinnerShell>
  );
}
