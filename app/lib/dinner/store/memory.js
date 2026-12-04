// lib/dinner/store/memory.js
// In-process store for local dev and tests. Same interface and the same
// unique constraints as the Postgres store. Transactions are serialised on
// one promise chain and roll back to a snapshot on throw, which is the
// guarantee the service relies on from Postgres row locks.
//
// It loses everything on restart and is per-process, so it refuses to run in
// production: a second lambda would have a different, empty database.

import { TABLES } from '../tables.js';
import { UniqueViolation } from '../errors.js';

const clone = (v) => (v == null ? v : structuredClone(v));

function emptyState() {
  return Object.fromEntries(Object.keys(TABLES).map((t) => [t, new Map()]));
}

function matches(row, where) {
  return Object.entries(where).every(([k, v]) => {
    if (v === undefined) return true;
    if (Array.isArray(v)) return v.includes(row[k] ?? null);
    return (row[k] ?? null) === v;
  });
}

export function createMemoryStore() {
  if (process.env.VERCEL_ENV === 'production') {
    throw new Error('DINNER_STORE=memory is refused in production. Set DATABASE_URL instead.');
  }
  let state = emptyState();
  let chain = Promise.resolve();

  function checkUnique(table, row, ignoreId) {
    for (const u of TABLES[table].unique) {
      if (u.where && !u.where(row)) continue;
      for (const other of state[table].values()) {
        if (other.id === ignoreId) continue;
        if (u.where && !u.where(other)) continue;
        if (u.cols.every((c) => (other[c] ?? null) === (row[c] ?? null))) throw new UniqueViolation(table);
      }
    }
  }

  const repo = {
    kind: 'memory',
    async get(table, id) {
      return clone(state[table].get(id)) || null;
    },
    async find(table, where = {}) {
      const out = [];
      for (const row of state[table].values()) if (matches(row, where)) out.push(clone(row));
      return out.sort((a, b) => (a.id < b.id ? -1 : 1));
    },
    async insert(table, obj) {
      const row = clone(obj);
      for (const k of Object.keys(row)) if (row[k] === undefined) delete row[k];
      checkUnique(table, row, null);
      state[table].set(row.id, row);
      return clone(row);
    },
    async update(table, id, patch) {
      const cur = state[table].get(id);
      if (!cur) return null;
      const next = { ...cur };
      for (const [k, v] of Object.entries(patch)) if (v !== undefined) next[k] = clone(v);
      checkUnique(table, next, id);
      state[table].set(id, next);
      return clone(next);
    },
    async remove(table, where) {
      let n = 0;
      for (const [id, row] of state[table]) {
        if (matches(row, where)) {
          state[table].delete(id);
          n++;
        }
      }
      return n;
    },
    // The chain already serialises every transaction.
    async lockEvent() {},
    async claimJobs(nowIso, limit, leaseUntilIso) {
      const paused = new Set([...state.events.values()].filter((e) => e.paused).map((e) => e.id));
      const due = [...state.jobs.values()]
        .filter((j) => j.runAt <= nowIso && !paused.has(j.eventId))
        .filter((j) => j.status === 'pending' || (j.status === 'running' && j.leaseUntil && j.leaseUntil < nowIso))
        .sort((a, b) => (a.runAt < b.runAt ? -1 : a.runAt > b.runAt ? 1 : a.id < b.id ? -1 : 1))
        .slice(0, limit);
      return due.map((j) => {
        const next = { ...j, status: 'running', leaseUntil: leaseUntilIso, attempts: (j.attempts || 0) + 1 };
        state.jobs.set(j.id, next);
        return clone(next);
      });
    },
  };

  return {
    kind: 'memory',
    tx(fn) {
      const run = chain.then(async () => {
        const snapshot = structuredClone(state);
        try {
          return await fn(repo);
        } catch (err) {
          state = snapshot;
          throw err;
        }
      });
      chain = run.catch(() => {});
      return run;
    },
    async close() {},
  };
}
