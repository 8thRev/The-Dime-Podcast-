// lib/dinner/store/index.js
// Picks the store once per process. Kept on globalThis so Next dev's module
// reloading does not hand each route a fresh, empty memory store.

import { AsyncLocalStorage } from 'node:async_hooks';
import { unavailable } from '../errors.js';
import { createMemoryStore } from './memory.js';

const G = (globalThis.__dinnerStore ??= { store: null, pending: null });
const als = new AsyncLocalStorage();

async function create() {
  if (process.env.DINNER_STORE === 'memory') {
    const store = createMemoryStore();
    if (process.env.DINNER_DEV_SEED === '1') {
      const { seedDevData } = await import('../devSeed.js');
      await seedDevData(store);
    }
    return store;
  }
  if (process.env.DATABASE_URL) {
    const { createPostgresStore } = await import('./postgres.js');
    return createPostgresStore(process.env.DATABASE_URL);
  }
  throw unavailable();
}

export async function getStore() {
  if (G.store) return G.store;
  if (!G.pending) G.pending = create().then((s) => (G.store = s)).finally(() => (G.pending = null));
  return G.pending;
}

/**
 * Run fn(repo) in one transaction. A nested call reuses the outer
 * transaction instead of deadlocking on the memory store's chain.
 */
export async function withTx(fn) {
  const current = als.getStore();
  if (current) return fn(current);
  const store = await getStore();
  return store.tx((repo) => als.run(repo, () => fn(repo)));
}

export function storeConfigured() {
  return process.env.DINNER_STORE === 'memory' || !!process.env.DATABASE_URL;
}

/** Tests only: start from an empty memory store. */
export function _resetStoreForTests() {
  G.store = createMemoryStore();
  G.pending = null;
  return G.store;
}
