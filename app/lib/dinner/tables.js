// lib/dinner/tables.js
// One description of every table, read by both stores. Every table lives in
// the dedicated `dinner` schema because the database is shared with another
// app. `cols` are real SQL
// columns (keys, foreign keys, anything a query or constraint needs); every
// other field lives in the row's `data` jsonb. `unique` mirrors the SQL
// constraints in db/dinner/001_init.sql so the memory store refuses exactly
// what Postgres refuses.

export const TABLES = {
  events: { sql: 'dinner.events', cols: ['id', 'slug', 'status', 'paused', 'createdAt'], unique: [{ cols: ['slug'] }] },
  venues: { sql: 'dinner.venues', cols: ['id', 'eventId'], unique: [] },
  registrations: {
    sql: 'dinner.registrations',
    cols: ['id', 'eventId', 'seq', 'emailNorm', 'status', 'createdAt'],
    unique: [{ cols: ['eventId', 'emailNorm'] }, { cols: ['eventId', 'seq'] }],
  },
  groups: { sql: 'dinner.groups', cols: ['id', 'eventId', 'status'], unique: [] },
  memberships: {
    sql: 'dinner.memberships',
    cols: ['id', 'eventId', 'groupId', 'registrationId', 'state', 'active'],
    // One live seat per guest per event: the database refuses a second.
    unique: [{ cols: ['registrationId'], where: (r) => r.active === true }],
  },
  tokens: {
    sql: 'dinner.tokens',
    cols: ['id', 'tokenHash', 'purpose', 'registrationId', 'eventId', 'expiresAt'],
    unique: [{ cols: ['tokenHash'] }],
  },
  jobs: {
    sql: 'dinner.jobs',
    cols: ['id', 'eventId', 'dedupeKey', 'kind', 'status', 'runAt', 'leaseUntil', 'attempts'],
    unique: [{ cols: ['dedupeKey'] }],
  },
  feedback: { sql: 'dinner.feedback', cols: ['id', 'eventId', 'registrationId'], unique: [{ cols: ['registrationId'] }] },
  alerts: { sql: 'dinner.alerts', cols: ['id', 'eventId', 'key', 'resolvedAt'], unique: [{ cols: ['eventId', 'key'] }] },
  audit: { sql: 'dinner.audit', cols: ['id', 'eventId', 'at'], unique: [] },
  observations: { sql: 'dinner.observations', cols: ['id', 'eventId', 'at'], unique: [] },
  optins: { sql: 'dinner.optins', cols: ['id', 'emailNorm', 'scope'], unique: [{ cols: ['emailNorm', 'scope'] }] },
};

export const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
