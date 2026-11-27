// Card layout: a small self-contained Sugiyama-style layered layout (no library).
//
// Later contexts rank higher ("later = above in the diagram"). We compute layers by
// longest-path layering over the edge set, order nodes within each layer by the
// barycenter of their neighbours (one sweep, enough at this size), then assign
// coordinates. The initial layout uses the truth so the first arrangement is
// sensible, with a seeded jitter so it does not leak the exact answer; after the
// student edits edges the layout re-ranks on the student's edges.
//
// Edge convention: [later, earlier]. Later = higher = smaller y.

// longest-path layer: number of steps down to a sink. The earliest contexts (near
// natural) are sinks = layer 0; later contexts have larger layer numbers. We then
// place higher layers (later) at the TOP (smaller y), so row index = maxLayer - layer.
function layersFor(ids, edges) {
  const adj = new Map(ids.map((id) => [id, []])); // later -> [earlier] (downward)
  const hasEdge = new Set();
  for (const [later, earlier] of edges) {
    if (hasEdge.has(`${later}>${earlier}`)) continue;
    hasEdge.add(`${later}>${earlier}`);
    adj.get(later)?.push(earlier);
  }
  const memo = new Map();
  const visiting = new Set();
  function depth(id) { // steps down to the earliest sink; earliest = 0
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) return 0; // break cycles defensively
    visiting.add(id);
    const downs = adj.get(id) || [];
    const d = downs.length ? Math.max(...downs.map(depth)) + 1 : 0;
    visiting.delete(id);
    memo.set(id, d);
    return d;
  }
  for (const id of ids) depth(id);
  return memo; // id -> depth (larger = later)
}

export function sugiyamaPositions(scenario, rng, studentEdges) {
  const ids = scenario.contexts.map((c) => c.id);
  const edges = studentEdges && studentEdges.length ? studentEdges : scenario.truthEdges;
  const height = layersFor(ids, edges);

  // group by depth (larger = later = top). Row 0 = latest = top.
  const maxDepth = Math.max(...ids.map((id) => height.get(id)));
  const byRow = new Map(); // row (0=top) -> [ids]
  for (const id of ids) {
    const row = maxDepth - height.get(id);
    if (!byRow.has(row)) byRow.set(row, []);
    byRow.get(row).push(id);
  }
  const rows = [...byRow.keys()].sort((a, b) => a - b);

  // order within each row by barycenter of neighbours
  const posInRow = new Map();
  for (const r of rows) byRow.get(r).forEach((id, i) => posInRow.set(id, i));
  const neighbours = new Map(ids.map((id) => [id, []]));
  for (const [later, earlier] of edges) {
    neighbours.get(later).push(earlier);
    neighbours.get(earlier).push(later);
  }
  for (const r of rows) {
    byRow.get(r).sort((a, b) => {
      const ba = avg(neighbours.get(a).map((n) => posInRow.get(n)));
      const bb = avg(neighbours.get(b).map((n) => posInRow.get(n)));
      return (isNaN(ba) ? 0 : ba) - (isNaN(bb) ? 0 : bb);
    });
    byRow.get(r).forEach((id, i) => posInRow.set(id, i));
  }

  const spacingX = 110, spacingY = 70;
  const positions = new Map();
  for (const r of rows) {
    const nodes = byRow.get(r);
    nodes.forEach((id, i) => {
      positions.set(id, {
        x: (i - (nodes.length - 1) / 2) * spacingX,
        y: r * spacingY, // row 0 = latest = top
      });
    });
  }
  // seeded jitter on the initial layout only
  if (!studentEdges || !studentEdges.length) {
    for (const [, p] of positions) {
      p.x += (rng() - 0.5) * 50;
      p.y += (rng() - 0.5) * 14;
    }
  }
  return positions;
}

function avg(xs) {
  const v = xs.filter((x) => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}
