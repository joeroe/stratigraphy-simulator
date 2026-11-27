// Property tests + validation fixtures. Run with: node test/run.js
import { makeRng, encodeCode, decodeCode } from '../src/rng.js';
import { generateScenario } from '../src/generator.js';
import { topoCheck, transitiveClosure, transitiveReduction, checkDiagram } from '../src/validate.js';

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL:', msg); }
}

// ---------- rng ----------
{
  const r1 = makeRng(42), r2 = makeRng(42);
  for (let i = 0; i < 100; i++) assert(r1() === r2(), 'rng deterministic');
  const seen = new Set();
  const r = makeRng(7);
  for (let i = 0; i < 1000; i++) { const v = r(); assert(v >= 0 && v < 1, 'rng range'); seen.add(v); }
  assert(seen.size === 1000, 'rng no obvious collisions');
  for (let level = 1; level <= 10; level++) {
    const seed = 123456789 + level;
    const code = encodeCode(level, seed);
    const back = decodeCode(code);
    assert(back && back.level === level && back.seed === seed >>> 0, `code roundtrip ${code}`);
  }
  assert(decodeCode('l3-7f2k9ab'.toUpperCase()) !== null, 'code case/format tolerance');
  assert(decodeCode('garbage') === null, 'code rejects garbage');
}

// ---------- generator properties ----------
import { verifyScenario } from '../src/generator.js';
const N = 500;
let verified = 0;
for (let trial = 0; trial < N; trial++) {
  const level = 1 + (trial % 10);
  const seed = trial * 2654435761 >>> 0;
  const sc = generateScenario(level, seed, makeRng(seed));
  const ids = new Set(sc.contexts.map((c) => c.id));

  // edges reference real contexts
  for (const [a, b] of sc.contactEdges) {
    assert(ids.has(a) && ids.has(b), `edges reference contexts (seed ${seed})`);
    assert(a !== b, 'no self edges');
  }
  // acyclic + single sink (natural = 100)
  assert(topoCheck(sc.contactEdges).ok, `contact graph acyclic (seed ${seed})`);
  const hasOut = new Set(sc.contactEdges.map(([a]) => a));
  const sinks = [...ids].filter((id) => !hasOut.has(id));
  assert(sinks.length === 1 && sinks[0] === 100, `single sink = natural (seed ${seed})`);
  // every context except natural has a path to natural
  const reach = transitiveClosure(sc.contactEdges);
  for (const c of sc.contexts) {
    if (c.id !== 100) assert(reach.get(c.id)?.has(100), `path to natural from ${c.id} (seed ${seed})`);
  }
  // truth = TR(contact)
  const tr = transitiveReduction(sc.contactEdges);
  assert(tr.length === sc.truthEdges.length, 'truth = TR(contact) size');
  const trKeys = new Set(tr.map(([a, b]) => `${a}>${b}`));
  assert(sc.truthEdges.every((e) => trKeys.has(`${e[0]}>${e[1]}`)), 'truth = TR(contact)');
  // the shipped scenario passes verification
  if (verifyScenario(sc)) verified++;
  else assert(false, `scenario fails verification (seed ${seed})`);
  // determinism
  const sc2 = generateScenario(level, seed, makeRng(seed));
  assert(JSON.stringify(sc2.truthEdges) === JSON.stringify(sc.truthEdges), 'scenario deterministic');
}
console.log(`generator: ${N} scenarios checked, ${verified} verified`);

// ---------- validation fixtures ----------
const L = (id) => `(${id})`;
{
  // simple chain + one branching: 104>103, 103>102, 102>100, 103>101, 101>100
  const truth = [[104, 103], [103, 102], [102, 100], [103, 101], [101, 100]];

  let r = checkDiagram(truth, truth, L);
  assert(r.verdict === 'correct', 'truth accepted');

  r = checkDiagram(truth, [...truth, [104, 102]], L); // redundant shortcut
  assert(r.verdict === 'shortcut', 'shortcut detected');
  assert(r.messages[0].includes('not in direct relation'), 'shortcut message');

  r = checkDiagram(truth, [...truth, [104, 100]], L);
  assert(r.verdict === 'shortcut', 'longer shortcut detected');

  r = checkDiagram(truth, truth.filter(([a, b]) => !(a === 103 && b === 102)), L);
  assert(r.verdict === 'ordering', 'missing edge → ordering error');
  assert(r.messages.some((m) => m.includes('missing a relation')), 'missing message');

  r = checkDiagram(truth, [[104, 103], [103, 104]], L);
  assert(r.verdict === 'cycle', 'cycle detected');

  // a single reversed relation: student connects 102 above 103 (truth has 103
  // above 102, via 104>103>102)
  const reversed = [[104, 103], [102, 103], [102, 100], [103, 101], [101, 100]];
  r = checkDiagram(truth, reversed, L);
  assert(r.verdict === 'ordering', 'reversed direction detected');
  assert(r.messages.some((m) => m.includes('the wrong way')), 'reversed message');

  // unrelated: two parallel chains 102>100 and 101>100
  const truth2 = [[102, 100], [101, 100]];
  r = checkDiagram(truth2, [...truth2, [102, 101]], L);
  assert(r.verdict === 'ordering', 'unrelated connection detected');
  assert(r.messages.some((m) => m.includes('no stratigraphic relation')), 'unrelated message');

  r = checkDiagram(truth, [], L);
  assert(r.verdict === 'ordering', 'empty answer → ordering error');
}

if (failures) { console.error(`${failures} FAILURES`); process.exit(1); }
console.log('all tests passed');
