// Validation of a student's diagram against the truth matrix.
//
// Edge convention: [later, earlier] ("later is directly above earlier").
//
//   T = truth matrix (transitively reduced contact graph)
//   S = student graph
//
//   1. S cyclic            → 'cycle'
//   2. S = T               → correct
//   3. TC(S) = TC(T), S⊋T  → 'shortcut': redundant non-stratigraphic connections
//                            (transitive shortcuts); the classic beginner error
//   4. TC(S) ≠ TC(T)       → 'ordering': reversed / unrelated / missing relations

export function topoCheck(nEdges) {
  // returns { ok: true } or { ok: false } if the graph has a cycle (Kahn's algorithm)
  const nodes = new Set();
  for (const [a, b] of nEdges) { nodes.add(a); nodes.add(b); }
  const indeg = new Map([...nodes].map((n) => [n, 0]));
  const adj = new Map([...nodes].map((n) => [n, []]));
  for (const [a, b] of nEdges) { indeg.set(b, indeg.get(b) + 1); adj.get(a).push(b); }
  const queue = [...nodes].filter((n) => indeg.get(n) === 0);
  let seen = 0;
  while (queue.length) {
    const n = queue.pop(); seen++;
    for (const m of adj.get(n)) {
      indeg.set(m, indeg.get(m) - 1);
      if (indeg.get(m) === 0) queue.push(m);
    }
  }
  return { ok: seen === nodes.size };
}

export function transitiveClosure(edges) {
  const nodes = new Set();
  for (const [a, b] of edges) { nodes.add(a); nodes.add(b); }
  const adj = new Map([...nodes].map((n) => [n, []]));
  for (const [a, b] of edges) adj.get(a).push(b);
  const reach = new Map();
  for (const n of nodes) {
    const seen = new Set();
    const stack = [...adj.get(n)];
    while (stack.length) {
      const m = stack.pop();
      if (seen.has(m)) continue;
      seen.add(m);
      stack.push(...adj.get(m));
    }
    reach.set(n, seen);
  }
  return reach; // Map node → Set of reachable nodes (excluding self)
}

export function transitiveReduction(edges) {
  const reach = transitiveClosure(edges);
  return edges.filter(([a, b]) => {
    // keep a→b only if no other path a→…→b exists
    for (const m of reach.get(a)) {
      if (m !== b && reach.get(m).has(b)) return false;
    }
    return true;
  });
}

const key = ([a, b]) => `${a}>${b}`;

export function checkDiagram(truthEdges, studentEdges, labelOf) {
  const label = labelOf || ((id) => `(${id})`);
  const sKey = new Set(studentEdges.map(key));

  if (!topoCheck(studentEdges).ok) {
    return {
      verdict: 'cycle',
      messages: ['Your diagram contains a loop — a context cannot be both above and below another.'],
    };
  }

  const tKey = new Set(truthEdges.map(key));
  if (tKey.size === sKey.size && [...tKey].every((k) => sKey.has(k))) {
    return { verdict: 'correct', messages: ['Correct! This is exactly the matrix of this section.'] };
  }

  const tcT = transitiveClosure(truthEdges);
  const tcS = transitiveClosure(studentEdges);
  const sameOrder = (a, b) => tcT.get(a)?.has(b) || false;
  const studentReachPairs = [];
  for (const [a, set] of tcS) for (const b of set) studentReachPairs.push([a, b]);
  const truthReachPairs = [];
  for (const [a, set] of tcT) for (const b of set) truthReachPairs.push([a, b]);

  const closuresEqual =
    studentReachPairs.length === truthReachPairs.length &&
    studentReachPairs.every(([a, b]) => sameOrder(a, b));

  const messages = [];

  if (closuresEqual) {
    // right ordering, extra edges: redundant non-stratigraphic connections
    const extras = studentEdges.filter(([a, b]) => !tKey.has(key([a, b])));
    for (const [a, b] of extras.slice(0, 3)) {
      messages.push(
        `${label(a)} and ${label(b)} are correctly ordered, but they are not in direct relation — ` +
        `the order is already implied by the rest of the diagram. The matrix records only direct stratigraphic relations.`
      );
    }
    return { verdict: 'shortcut', messages };
  }

  // ordering errors
  const reversed = studentEdges.filter(([a, b]) => sameOrder(b, a));
  for (const [a, b] of reversed.slice(0, 3)) {
    messages.push(`${label(a)} is below ${label(b)}, not above — this connection goes the wrong way.`);
  }
  const unrelated = studentEdges.filter(([a, b]) => !sameOrder(a, b) && !sameOrder(b, a));
  for (const [a, b] of unrelated.slice(0, 3)) {
    messages.push(`${label(a)} and ${label(b)} have no stratigraphic relation — they should not be connected.`);
  }
  const missing = truthReachPairs.filter(([a, b]) => !tcS.get(a)?.has(b));
  if (!reversed.length && !unrelated.length && missing.length) {
    const missingDirect = truthEdges.filter(([a, b]) => !tcS.get(a)?.has(b));
    for (const [a, b] of (missingDirect.length ? missingDirect : missing).slice(0, 3)) {
      messages.push(`You are missing a relation: ${label(a)} lies directly above ${label(b)}.`);
    }
  }
  if (!messages.length) messages.push('The ordering of the contexts is not right yet — compare it with the section.');
  return { verdict: 'ordering', messages };
}
