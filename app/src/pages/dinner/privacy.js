// /dinner/privacy: the privacy notice for the Table for Six pilot.
//
// Deliberately NOT behind DINNER_ENABLED. Turning the pilot off must not take
// away the notice from people whose details we still hold (the same rollback
// rule that keeps withdraw and cancel links working). noindex, and excluded
// from the sitemap in next-sitemap.config.js.

import Link from 'next/link';
import DinnerShell, { DINNER_CONTACT_EMAIL } from '@/src/components/dinner/DinnerShell';

const SECTIONS = [
  {
    title: 'What we collect',
    body: [
      'When you sign up: your first name and email address, your part of the industry, and the answers you give about times, budget, food, how far you will travel and any dietary accommodation. Optionally, how long you have been in cannabis, a broad region and one conversation starter.',
      'We also record that you confirmed you are 21 or older, that you approved your card, and what you do with your offer (yes, no, cancel).',
    ],
  },
  {
    title: 'What tablemates see',
    body: [
      'Before dinner, the people at your table see your card: your part of the industry, plus your experience band, region and conversation starter only if you chose to show them. You see the card before you sign up and have to approve it.',
      'They never see your name, email, company, title, photo, age or gender. You meet in person at the table.',
    ],
  },
  {
    title: 'A small group is easier to recognise',
    body: [
      'With six to eight people at a small show, a segment plus a region plus a specific conversation starter can be enough for someone to guess who you are. That is why the regions are broad and every extra field is optional. If you want to stay hard to spot, leave them off your card.',
    ],
  },
  {
    title: 'Who else sees your details',
    body: [
      'The Dime team running the pilot can see your name and email when we need to contact you about your dinner. The restaurant gets the headcount, the name the table is booked under and any dietary accommodations, never your name or email.',
      'We do not sell or share your details with sponsors or anyone else.',
    ],
  },
  {
    title: 'Emails',
    body: [
      'We only email you about this dinner: confirming your address, your offer, your plans, a reminder, and one feedback email the morning after. There is no marketing list. Signing up does not add you to the newsletter or anything else.',
    ],
  },
  {
    title: 'How long we keep it',
    body: [
      'About 90 days after the dinner, we delete your details or strip them down so they can no longer be tied to you. We keep only anonymous counts, like how many people signed up and how many came.',
    ],
  },
  {
    title: 'Changing your mind',
    body: [
      'Every email has a link to update your answers or take your name off the list. To have everything deleted sooner, email us and we will do it by hand. You do not need to give a reason.',
    ],
  },
  {
    title: 'Analytics',
    body: [
      'The private links in our emails are left out of site analytics entirely, so what you do on those pages is not reported to Google Analytics or Vercel.',
    ],
  },
];

export default function DinnerPrivacy() {
  return (
    <DinnerShell
      title="Table for Six privacy notice"
      description="What the Table for Six dinner pilot collects, what tablemates see, how long we keep it and how to have it deleted."
      path="/dinner/privacy"
      noindex
    >
      <section className="band">
        <div className="wrap wrap--prose page-head page-body">
          <span className="eyebrow eyebrow--accent">Table for Six</span>
          <h1 className="page-title page-title--article">Privacy, in plain English.</h1>
          <p className="lede">
            This covers the Table for Six dinner pilot. The rest of the site is covered by our{' '}
            <Link href="/privacy">main privacy policy</Link>.
          </p>
          {SECTIONS.map((s) => (
            <div key={s.title} className="dn-section">
              <h2 className="dn-steps-title">{s.title}</h2>
              {s.body.map((p) => (
                <p key={p.slice(0, 24)} className="dn-body">
                  {p}
                </p>
              ))}
            </div>
          ))}
          <div className="dn-section">
            <h2 className="dn-steps-title">Contact</h2>
            <p className="dn-body">
              Deletion requests and questions: <a href={`mailto:${DINNER_CONTACT_EMAIL}`}>{DINNER_CONTACT_EMAIL}</a>.
            </p>
          </div>
        </div>
      </section>
    </DinnerShell>
  );
}
