// lib/dinner/preview.js
// The anonymous "who's coming" list. Only fields the guest approved at
// signup, and never name, email, company, title or anything typed outside
// the conversation starter.
//
// Suppression: at a small show "Investor, Canada, 10+ years" can be one
// person. Segment is always shown (it is the approved headline). Region and
// experience are quasi-identifiers, so a guest's shown (region, experience)
// pair must be shared by at least one other guest at the table; if it is
// unique, experience is dropped, and if the region alone is then unique,
// region is dropped too. Labels are in a seeded order, not signup order,
// so "Guest 1" says nothing about who signed up first.

import { shuffle } from './random.js';

function shown(reg) {
  return {
    region: reg.shareRegion && reg.region ? reg.region : null,
    experience: reg.shareExperience && reg.experience ? reg.experience : null,
  };
}

export function previewGuests(regs, viewerId, seed) {
  const ordered = shuffle(
    [...regs].sort((a, b) => (a.id < b.id ? -1 : 1)),
    `${seed}:labels`
  );
  const base = ordered.map(shown);
  const out = base.map((b) => ({ ...b }));

  for (let i = 0; i < out.length; i++) {
    const pairCount = base.filter((o) => o.region === base[i].region && o.experience === base[i].experience).length;
    if (out[i].experience && pairCount < 2) out[i].experience = null;
    if (out[i].region) {
      const regionCount = base.filter((o) => o.region === base[i].region).length;
      if (regionCount < 2 && pairCount < 2) out[i].region = null;
    }
  }

  return ordered.map((reg, i) => ({
    label: `Guest ${i + 1}`,
    segment: reg.segment,
    experience: out[i].experience,
    region: out[i].region,
    starter: reg.shareStarter && reg.starter && !reg.starterHidden ? reg.starter : null,
    isYou: reg.id === viewerId,
  }));
}
