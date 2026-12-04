// src/components/dinner/TokenState.js
// What a token page shows when the link does not work: unknown (mistyped,
// already replaced, or never ours), expired, or our side being down
// ('unavailable', see tokenView.js). Each says what to do next and who to
// write to. None says whether an email address is registered.

import Link from 'next/link';
import DinnerShell, { DINNER_CONTACT_EMAIL } from './DinnerShell';

export default function TokenState({ view, title = 'Link not working' }) {
  const expired = view?.state === 'expired';
  const down = view?.state === 'unavailable';
  const email = (expired && view.supportEmail) || DINNER_CONTACT_EMAIL;
  return (
    <DinnerShell title={title} isPrivate>
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six</span>
          <h1 className="page-title page-title--article">
            {down ? 'This is on us.' : expired ? 'This link has expired.' : 'We could not find that link.'}
          </h1>
          <p className="lede">
            {down
              ? 'We cannot load your dinner details right now. Nothing has changed on your side. Try the same link again in a few minutes.'
              : expired
              ? `Links in our emails only work for a while, so an old one cannot be used by someone who finds it later.${view.eventName ? ` This one was for ${view.eventName}.` : ''}`
              : 'It may have been mistyped or cut off by your email app, or a newer email replaced it. Try the link in the most recent email we sent you.'}
          </p>
          <p className="dn-body">
            Still stuck? Email <a href={`mailto:${email}`}>{email}</a> and we will sort it out by hand. You do not
            need to tell us anything beyond which dinner it is about.
          </p>
          <p className="dn-body">
            <Link href="/dinner/privacy">How we handle your details</Link>
          </p>
        </div>
      </section>
    </DinnerShell>
  );
}
