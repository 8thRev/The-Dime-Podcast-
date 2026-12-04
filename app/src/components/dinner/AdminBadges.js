// src/components/dinner/AdminBadges.js
// Status pills for the admin console. Colour is never the only signal: the
// text always says the state.

import s from './Admin.module.css';

const TONE = {
  // events
  draft: 'info', open: 'ok', closed: 'neutral', matching: 'warn', offered: 'warn', reserved: 'ok', completed: 'neutral', canceled: 'danger',
  // jobs
  pending: 'neutral', running: 'info', sent: 'ok', failed: 'danger', skipped: 'neutral',
  // members and registrations
  accepted: 'ok', declined: 'neutral', expired: 'warn', withdrawn: 'neutral', confirmed: 'ok', waitlisted: 'warn',
  verified: 'ok', unverified: 'warn', interested: 'neutral',
};

const CLASS = { ok: s.badgeOk, warn: s.badgeWarn, danger: s.badgeDanger, info: s.badgeInfo, neutral: '' };

export function Badge({ tone = 'neutral', children }) {
  return <span className={`${s.badge} ${CLASS[tone] || ''}`}>{children}</span>;
}

export function AdminStatusBadge({ status, paused }) {
  return (
    <span className={s.btnRow}>
      <Badge tone={TONE[status] || 'neutral'}>{status || 'unknown'}</Badge>
      {paused && <Badge tone="warn">paused</Badge>}
    </span>
  );
}
