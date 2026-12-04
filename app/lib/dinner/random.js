// lib/dinner/random.js
// Seeded randomness. The same seed and the same input always give the same
// tables, so an admin can regenerate a draft and explain any result.

import { createHash, randomBytes } from 'node:crypto';

export const newSeed = () => randomBytes(6).toString('hex');

function seedInt(seed) {
  return createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
}

// mulberry32: small, fast, good enough for shuffling a guest list.
export function rng(seed) {
  let a = seedInt(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, seed) {
  const out = [...list];
  const next = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
