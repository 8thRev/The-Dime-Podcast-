// lib/dinner/errors.js
// A DinnerError carries the HTTP status the contract promises for it, so
// routes map errors without guessing. Messages are shown to the guest: plain,
// no internals, no PII.

export class DinnerError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.name = 'DinnerError';
    this.status = status;
    if (fields) this.fields = fields;
  }
}

export const badRequest = (message, fields) => new DinnerError(400, message, fields);
export const notFound = (message = 'Not found') => new DinnerError(404, message);
export const conflict = (message) => new DinnerError(409, message);
export const gone = (message = 'This link has expired') => new DinnerError(410, message);
export const unavailable = (message = 'Dinner signups are not available right now') => new DinnerError(503, message);

// Thrown by both stores on a unique constraint, so callers can treat a
// concurrent duplicate the same way in memory and in Postgres.
export class UniqueViolation extends Error {
  constructor(table) {
    super(`unique violation on ${table}`);
    this.name = 'UniqueViolation';
    this.code = 'unique';
  }
}
