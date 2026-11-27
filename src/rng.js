// Seeded PRNG (mulberry32) + scenario seed codes.
// A scenario is fully determined by (difficulty level, seed). The code shown to
// students (e.g. "L3-7F2K9") encodes both, so a scenario can be reproduced in class.

export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randInt(rng, lo, hi) { // inclusive
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function choice(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O, U

// mulberry32's output is a permutation of the 32-bit seeds, so to produce an
// arbitrary seed from play we draw a float and scale it.
export function randomSeed(rng) {
  return Math.floor(rng() * 0x100000000) >>> 0;
}

export function encodeCode(level, seed) {
  // 7 base-32 chars = 35 bits, enough for a 32-bit seed
  let s = seed >>> 0, out = '';
  for (let i = 0; i < 7; i++) {
    out = CODE_ALPHABET[s % 32] + out;
    s = Math.floor(s / 32);
  }
  return 'L' + level + '-' + out;
}

export function decodeCode(code) {
  const m = /^\s*L?(\d+)[-\s]?([0-9A-HJKM-NP-TV-Z]{7})\s*$/i.exec(code || '');
  if (!m) return null;
  let seed = 0;
  for (const ch of m[2].toUpperCase()) {
    const v = CODE_ALPHABET.indexOf(ch);
    if (v < 0) return null;
    seed = seed * 32 + v;
  }
  return { level: parseInt(m[1], 10), seed: seed >>> 0 };
}
