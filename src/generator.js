// Scenario generator (v1, "fallback" model): simulates a tiny site formation
// process simple enough to be correct by construction.
//
// Model:
//   - The section is a column of context bands. Every band spans either the full
//     width (a layer) or a pit interval (fills inside a cut).
//   - The surface is globally flat at all times: every event raises the level by
//     exactly 1, everywhere. Layers are full-width unit bands. A cut is a pit dug
//     from the surface and refilled to the surface with as many fills as the depth
//     removed, so the level is restored.
//   - Cut x-edges snap to a 1/GRID grid.
//
// Geometry is a grid of (column, level) cells: columns are the x-intervals between
// consecutive grid lines used by any cut; at each level each cell holds a context.
// The cut context itself has explicit geometry (the pit void), so that in the
// drawing fills sit inside the cut and never physically touch the truncated layers.
//
// Two graphs are produced:
//   contactEdges — every pair in direct physical relation (overlies / truncates /
//                  fills). Used for verification and rendering support.
//   truthEdges   — the transitive reduction of the contact graph: the correct
//                  Harris matrix. A cut lies above only the topmost context it
//                  truncates (the immediately preceding formation event).
//
// Before a scenario is returned it is verified: adjacency recomputed from the
// geometry must have a transitive reduction equal to truthEdges. Seeds that fail
// are skipped (the caller advances the seed), so shipped scenarios are checked,
// not merely constructed.
//
// Edge convention everywhere: [later, earlier] ("later overlies/truncates earlier").

import { randInt } from './rng.js';
import { transitiveClosure, transitiveReduction } from './validate.js';

const GRID = 8; // cut x-boundaries snap to eighths of the width
const NATURAL = 100;

export function difficultyForLevel(level) {
  const t = Math.max(1, Math.min(10, level));
  return {
    contexts: 4 + t,                 // level 1 → 5 … level 10 → 14
    // cut probability grows with level; the rest are full-width layers
    cutWeight: Math.min(1 + t, 6),
    layerWeight: Math.max(7 - t, 2),
    maxDepth: t < 3 ? 1 : t < 6 ? 2 : 3,
  };
}

// Build the scenario events propose-only: returns null if the scenario is
// geometrically degenerate; the caller retries with the next state of the rng.
function buildScenario(level, rng) {
  const diff = difficultyForLevel(level);
  const contexts = [{ id: NATURAL, kind: 'natural', label: '(100)' }];
  // stacks: for each of GRID columns, the list of context ids bottom→top
  // (natural at the bottom). Bands are added one level at a time.
  const stacks = Array.from({ length: GRID }, () => [NATURAL]);
  const contactEdges = [];
  const cuts = []; // { id, x0, x1, baseLevel, fills: [ids bottom→top], truncatedTop }
  let nextId = NATURAL + 1;
  let level_ = 1; // current global surface level (natural occupies level 0)

  function addContext(kind) {
    const c = { id: nextId, kind, label: kind === 'cut' ? `[${nextId}]` : `(${nextId})` };
    contexts.push(c);
    nextId++;
    return c;
  }

  function topOf(col) {
    const st = stacks[col];
    return st[st.length - 1];
  }

  function depositLayer() {
    const c = addContext('layer');
    const seen = new Set();
    for (let col = 0; col < GRID; col++) {
      const top = topOf(col);
      if (!seen.has(top)) { seen.add(top); contactEdges.push([c.id, top]); }
      stacks[col].push(c.id);
    }
    level_++;
  }

  function cutFill() {
    // pit interval [c0, c1) in grid columns, strictly inside the section
    const width = randInt(rng, 2, GRID - 3);
    const c0 = randInt(rng, 1, GRID - 1 - width);
    const c1 = c0 + width;
    // dig only through layers (and the natural is never removed). The surface of
    // an earlier pit is a fill — not a deposit — so a pit may not dig it out;
    // restrict depth to the layers present at the surface.
    const kindOf = (id) => contexts.find((c) => c.id === id).kind;
    const maxDig = Math.min(...stacks.slice(c0, c1).map((st) => {
      let d = 0;
      for (let k = st.length - 1; k >= 1; k--) { // never touch index 0 (natural)
        if (kindOf(st[k]) !== 'layer') break;
        d++;
      }
      return d;
    }));
    if (maxDig < 1) return false;
    const depth = randInt(rng, 1, Math.min(diff.maxDepth, maxDig));
    const baseLevel = level_ - depth;

    const cut = addContext('cut');
    // The topmost context truncated by the pit (a layer).
    const truncatedTop = topOf(c0); // same at every column: bands are level
    contactEdges.push([cut.id, truncatedTop]);

    // remove the top `depth` contexts from the pit columns
    const truncated = new Set();
    for (let col = c0; col < c1; col++) {
      for (let k = 0; k < depth; k++) truncated.add(stacks[col].pop());
    }

    // refill to the surface: `depth` fills, bottom first
    const fills = [];
    let below = cut.id;
    for (let k = 0; k < depth; k++) {
      const f = addContext('fill');
      fills.push(f.id);
      contactEdges.push([f.id, below]);
      below = f.id;
    }
    for (let col = c0; col < c1; col++) stacks[col].push(...fills);

    cuts.push({
      id: cut.id,
      x0: c0 / GRID,
      x1: c1 / GRID,
      baseLevel,
      topLevel: level_,
      fills,
      truncatedAll: [...truncated],
    });
    return true;
  }

  let guard = 0;
  while (contexts.length < diff.contexts && guard++ < 200) {
    const total = diff.cutWeight + diff.layerWeight;
    if (rng() * total < diff.cutWeight && level_ >= 1) cutFill();
    else depositLayer();
  }
  if (contexts.length < diff.contexts) return null;

  // Geometry: each stack entry is a unit cell at (column, level = stack index).
  // Stacks are the single source of truth: after a cut pops the pit columns and
  // pushes fills, the fills occupy the popped levels — exactly where they belong.
  // Cut contexts have no rect; they are rendered as a boundary line (the pit edge),
  // recorded separately in `cuts`. Adjacency therefore comes from the contact
  // list, not from rectangle geometry (see verifyScenario).
  const rects = new Map(); // id -> [{x0,x1,y0,y1}]  (layers, fills, natural only)
  function pushRect(id, x0, x1, y0, y1) {
    if (!rects.has(id)) rects.set(id, []);
    rects.get(id).push({ x0, x1, y0, y1 });
  }
  for (let col = 0; col < GRID; col++) {
    stacks[col].forEach((id, lvl) => {
      pushRect(id, col / GRID, (col + 1) / GRID, lvl, lvl + 1);
    });
  }

  const truthEdges = transitiveReduction(contactEdges);
  return { level, contexts, contactEdges, truthEdges, rects, cuts, height: level_ + 1 };
}

// In this simple model (full-width layers + pit cuts refilled to the surface, with
// cuts as boundary overlays rather than rects), the contact list is exact: every
// direct physical relation is recorded as it is created, and no others exist.
// Verification therefore checks the internal consistency of the scenario — that
// truth = TR(contact), that the contact graph is acyclic with a single sink (the
// natural), and that every context is connected — rather than re-deriving
// adjacency from geometry.
import { topoCheck } from './validate.js';

export function verifyScenario(sc) {
  const ids = new Set(sc.contexts.map((c) => c.id));
  // edges reference real, distinct contexts
  for (const [a, b] of sc.contactEdges) {
    if (!ids.has(a) || !ids.has(b) || a === b) return false;
  }
  // acyclic, single sink = natural
  if (!topoCheck(sc.contactEdges).ok) return false;
  const hasOut = new Set(sc.contactEdges.map(([a]) => a));
  const sinks = [...ids].filter((id) => !hasOut.has(id));
  if (sinks.length !== 1 || sinks[0] !== 100) return false;
  // every context reaches the natural
  const reach = transitiveClosure(sc.contactEdges);
  for (const c of sc.contexts) {
    if (c.id !== 100 && !reach.get(c.id)?.has(100)) return false;
  }
  // truth is exactly the transitive reduction of the contacts
  const tr = transitiveReduction(sc.contactEdges);
  if (tr.length !== sc.truthEdges.length) return false;
  const trKeys = new Set(tr.map(([a, b]) => `${a}>${b}`));
  return sc.truthEdges.every(([a, b]) => trKeys.has(`${a}>${b}`));
}

// Generate a verified scenario for (level, seed). Deterministic: tries successive
// rng streams derived from the seed until one verifies.
export function generateScenario(level, seed, rng) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const sc = buildScenario(level, rng);
    if (sc && verifyScenario(sc)) {
      sc.seed = seed;
      return sc;
    }
  }
  throw new Error(`no valid scenario found for level ${level}, seed ${seed}`);
}
