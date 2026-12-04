// src/components/dinner/GuestCard.js
// One seat at the table, as a tablemate sees it. This is the whole of what
// anyone learns about anyone else before dinner: a segment, and only what
// that guest chose to share (experience band, broad region, a conversation
// starter). Never a name, company, title, photo, age or gender. A field the
// guest did not share is simply absent; nothing is filled in on their behalf.
//
// The signup and manage forms render this same component as the preview, so
// "what tablemates will see" cannot drift from what they actually see.

import { SEGMENTS, EXPERIENCE_BANDS, REGIONS, labelOf } from '@/lib/dinner/options';

export default function GuestCard({ label, segment, experience, region, starter, isYou = false, preview = false }) {
  const segmentLabel = labelOf(SEGMENTS, segment) || 'Segment not picked yet';
  const details = [labelOf(EXPERIENCE_BANDS, experience), labelOf(REGIONS, region)].filter(Boolean);
  return (
    <article className={`dn-guest${isYou ? ' dn-guest--you' : ''}`} aria-label={isYou ? `${label}, you` : label}>
      <div className="dn-guest-top">
        <span className="eyebrow">{label}</span>
        {isYou && <span className="dn-you">{preview ? 'Preview of you' : 'You'}</span>}
      </div>
      <p className="dn-guest-segment">{segmentLabel}</p>
      {details.length > 0 && <p className="meta">{details.join(' · ')}</p>}
      {starter ? (
        <div className="dn-guest-starter">
          <span className="meta">Could talk for hours about</span>
          <p>{starter}</p>
        </div>
      ) : null}
    </article>
  );
}
