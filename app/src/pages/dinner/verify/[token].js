// /dinner/verify/<token>: confirm an email address. The GET only renders a
// button; the confirmation is a POST, so a mail scanner opening the link does
// not confirm anything. Confirming is not an RSVP, and the page says so.

import { useState } from 'react';
import Link from 'next/link';
import DinnerShell from '@/src/components/dinner/DinnerShell';
import TokenState from '@/src/components/dinner/TokenState';
import usePost, { failureText } from '@/src/components/dinner/usePost';
import { formatDateTime } from '@/src/components/dinner/format';
import { tokenPageProps } from '@/src/components/dinner/tokenView';

export const getServerSideProps = (ctx) => tokenPageProps(ctx, 'verify', { gated: true });

export default function DinnerVerify({ view, token }) {
  const [post, req] = usePost('/api/dinner/verify');
  const [done, setDone] = useState(view.state === 'ok' && view.alreadyVerified);
  const [manageUrl, setManageUrl] = useState(null);
  const [expired, setExpired] = useState(false);

  if (view.state !== 'ok' || expired) {
    return <TokenState view={expired ? { state: 'expired', eventName: view.event?.name, supportEmail: view.event?.supportEmail } : view} />;
  }
  const { event } = view;

  async function confirm() {
    const r = await post({ token });
    if (r.ok) {
      setDone(true);
      setManageUrl(typeof r.data.manageUrl === 'string' ? r.data.manageUrl : null);
    } else if (r.code === 410) {
      setExpired(true);
    }
  }

  return (
    <DinnerShell title="Confirm your email" isPrivate>
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six, {event.conference}</span>
          {done ? (
            <>
              <h1 className="page-title page-title--article">You&apos;re confirmed.</h1>
              <p className="lede">
                That is all for now. This is not an RSVP: you have not committed to anything.
              </p>
              <p className="dn-body">
                Signups close {formatDateTime(event.registrationClosesAt, event.timezone)}. Shortly after, we email you
                a private link to see who&apos;s coming to dinner, and you decide from there.
              </p>
              {manageUrl ? (
                <p className="dn-body">
                  <a href={manageUrl}>Update your answers or take your name off the list</a>
                </p>
              ) : (
                <p className="dn-body">Your confirmation email has a link to update your answers or take your name off the list.</p>
              )}
            </>
          ) : (
            <>
              <h1 className="page-title page-title--article">One tap and you&apos;re confirmed.</h1>
              <p className="lede">
                This tells us the address is yours. It is not an RSVP and does not commit you to anything.
              </p>
              <div className="dn-actions">
                <button type="button" className="btn-teal dn-btn" onClick={confirm} disabled={req.status === 'sending'}>
                  {req.status === 'sending' ? 'Confirming…' : 'Confirm my email'}
                </button>
              </div>
              <div aria-live="assertive" className="dn-status">
                {req.status === 'error' && <p className="dn-error">{failureText(req.code, req.error, event.supportEmail)}</p>}
              </div>
            </>
          )}
          <p className="meta dn-gap">
            Questions? <a href={`mailto:${event.supportEmail}`}>{event.supportEmail}</a> ·{' '}
            <Link href="/dinner/privacy">Privacy</Link>
          </p>
        </div>
      </section>
    </DinnerShell>
  );
}
