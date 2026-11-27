// Workspace: connections-only interaction, hand-rolled on d3 (vendored global).
//
// One gesture: drag a card onto another card to connect them — the dragged card
// overlies the other. Drag a card to an empty spot just to move it. After any
// change to the connections, the whole diagram settles into a clean layered
// layout (layout.js). Click an edge to delete it. No constraints while editing —
// wrong directions and phantom edges are allowed, because students' mistakes are
// the data they bring to the follow-up lesson.
//
// Edge convention: [later, earlier] ("later overlies earlier").

import { sugiyamaPositions } from './layout.js';

const CW = 84, CH = 40; // card size
const ANIM = 280; // settle animation, ms

export function createWorkspace(container, scenario, rng, onChange) {
  container.innerHTML = '';
  const width = container.clientWidth || 480;
  const height = 440;

  const svg = d3.select(container)
    .append('svg')
    .attr('class', 'workspace-svg')
    .attr('width', width)
    .attr('height', height);

  // arrowhead marker
  svg.append('defs').append('marker')
    .attr('id', 'arrow').attr('markerWidth', 10).attr('markerHeight', 10)
    .attr('refX', 8).attr('refY', 3).attr('orient', 'auto').attr('markerUnits', 'strokeWidth')
    .append('path').attr('d', 'M0,0 L8,3 L0,6 z').attr('fill', '#3a2f22');

  const gRoot = svg.append('g');
  const edgeLayer = gRoot.append('g');
  const cardLayer = gRoot.append('g');

  const edges = []; // [later, earlier]
  const cards = new Map(); // id -> {x, y, sel}

  const initial = sugiyamaPositions(scenario, rng);

  const cardsSel = cardLayer.selectAll('g.card')
    .data(scenario.contexts, (c) => c.id)
    .join((enter) => {
      const g = enter.append('g').attr('class', 'card').style('cursor', 'grab');
      g.append('rect')
        .attr('x', -CW / 2).attr('y', -CH / 2).attr('width', CW).attr('height', CH)
        .attr('rx', 6).attr('fill', '#f4ede0').attr('stroke', '#3a2f22').attr('stroke-width', 1.5);
      g.append('text')
        .attr('text-anchor', 'middle').attr('dy', 5)
        .attr('font-size', 16).attr('font-family', 'Georgia, serif')
        .text((c) => c.label);
      return g;
    });

  cardsSel.each(function (c) {
    const p = initial.get(c.id);
    cards.set(c.id, { x: p.x + width / 2, y: p.y + 60, sel: d3.select(this) });
  });
  layoutCards();

  function layoutCards(animate = false) {
    for (const c of cards.values()) {
      (animate ? c.sel.transition().duration(ANIM) : c.sel)
        .attr('transform', `translate(${c.x},${c.y})`);
    }
  }

  // ---- drag: move a card; dropping it onto another card connects them ----
  const drag = d3.drag()
    .filter((event) => !event.ctrlKey) // allow any button; synthetic events have button undefined
    .on('start', () => {
      // stop any settle animation still running so it doesn't fight the pointer
      cardsSel.interrupt();
      edgeLayer.selectAll('line').interrupt();
    })
    .on('drag', (event, c) => {
      const k = cards.get(c.id);
      k.x += event.dx; k.y += event.dy;
      layoutCards();
      redrawEdges();
      // highlight the card that would be connected on drop
      const t = pickCard(k.x, k.y, c.id);
      cardsSel.classed('drop-target', (d) => d.id === t);
    })
    .on('end', (event, c) => {
      const k = cards.get(c.id);
      const t = pickCard(k.x, k.y, c.id);
      cardsSel.classed('drop-target', false);
      if (t != null) {
        if (!edges.some(([a, b]) => a === c.id && b === t)) {
          edges.push([c.id, t]); // dragged card overlies the target
          onChange && onChange();
        }
        settle(); // tidy up (also snaps back if the edge already existed)
      } else {
        redrawEdges(); // plain move: edges follow the card
      }
    });

  cardsSel.call(drag);

  // the card under the dragged card's centre (excluding itself)
  function pickCard(x, y, exceptId) {
    for (const [id, c] of cards) {
      if (id === exceptId) continue;
      if (Math.abs(x - c.x) <= CW / 2 && Math.abs(y - c.y) <= CH / 2) return id;
    }
    return null;
  }

  function redrawEdges(animate = false) {
    const joined = edgeLayer.selectAll('line').data(edges, ([a, b]) => `${a}>${b}`)
      .join(
        (enter) => enter.append('line')
          .attr('stroke', '#3a2f22').attr('stroke-width', 2)
          .attr('marker-end', 'url(#arrow)')
          .style('cursor', 'pointer')
          .on('click', (event, [a, b]) => {
            const i = edges.findIndex(([x, y]) => x === a && y === b);
            if (i >= 0) { edges.splice(i, 1); onChange && onChange(); settle(); }
          }),
      );
    const apply = (sel) => sel
      .attr('x1', ([a]) => cards.get(a).x)
      .attr('y1', ([a]) => cards.get(a).y + CH / 2)
      .attr('x2', ([, b]) => cards.get(b).x)
      .attr('y2', ([, b]) => cards.get(b).y - CH / 2);
    apply(animate ? joined.transition().duration(ANIM) : joined);
  }

  // settle into a clean layered layout based on current edges
  function settle() {
    const pos = sugiyamaPositions(scenario, rng, edges);
    for (const [id, p] of pos) {
      const c = cards.get(id);
      c.x = p.x + width / 2; c.y = p.y + 60;
    }
    layoutCards(true);
    redrawEdges(true);
  }

  return {
    getEdges: () => edges.map(([a, b]) => [a, b]),
    reset() { edges.length = 0; settle(); },
    settle,
  };
}
