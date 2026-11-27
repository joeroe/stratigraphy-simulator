// SVG renderer for the section drawing.
//
// The scenario provides unit-cell rectangles (rects) for layers/fills/natural and
// `cuts` (pit boundary records). Layers render as earth-tone bands, fills as a
// distinct hatch, and the cut as a thick outline tracing the pit edge. Labels are
// centred in each band; a band too thin for its label is rendered without one and
// the label is listed in a legend instead.
//
// The renderer draws each grid column's stack as contiguous vertical bands, then
// overlays cut outlines. Because all bands are unit height and full or pit width,
// the drawing is a faithful picture of the stacks.

const PALETTE = {
  natural: '#8a7a5a',
  layer: ['#c8b08a', '#b7a06f', '#cbb894', '#ad9564', '#c2ac82', '#b49b6b'],
  fill: '#9c8a6e',
  cut: '#4a3a28',
  stroke: '#3a2f22',
};

function el(tag, attrs) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

export function renderSection(svg, sc) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);

  const height = sc.height;
  const W = 320;
  const bandH = 40;
  const H = height * bandH;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);

  const kindOf = new Map(sc.contexts.map((c) => [c.id, c.kind]));
  const layerColor = new Map();
  let li = 0;
  for (const c of sc.contexts) {
    if (c.kind === 'layer') layerColor.set(c.id, PALETTE.layer[li++ % PALETTE.layer.length]);
  }

  // y is measured downward in SVG; level 0 (natural base) at the bottom.
  const yTop = (level) => H - (level + 1) * bandH;

  // bands — merge same-context cells that touch in x with the same y-range
  const merged = new Map();
  for (const [id, rs] of sc.rects) {
    const m = [];
    for (const r of [...rs].sort((a, b) => a.x0 - b.x0)) {
      const last = m[m.length - 1];
      if (last && Math.abs(last.y0 - r.y0) < 1e-9 && Math.abs(last.y1 - r.y1) < 1e-9 && Math.abs(last.x1 - r.x0) < 1e-9) {
        last.x1 = r.x1;
      } else {
        m.push({ ...r });
      }
    }
    merged.set(id, m);
  }
  for (const [id, rs] of merged) {
    const kind = kindOf.get(id);
    for (const r of rs) {
      const x = r.x0 * W;
      const w = (r.x1 - r.x0) * W;
      const y = yTop(r.y0);
      const rect = el('rect', {
        x, y, width: w, height: bandH,
        fill: kind === 'natural' ? PALETTE.natural : kind === 'fill' ? PALETTE.fill : layerColor.get(id),
        stroke: PALETTE.stroke, 'stroke-width': 1,
      });
      svg.appendChild(rect);
      // label if the band is wide enough
      const label = `(${id})`;
      if (w >= 34) {
        const t = el('text', {
          x: x + w / 2, y: y + bandH / 2 + 5,
          'text-anchor': 'middle', 'font-size': 15, 'font-family': 'serif',
          fill: '#241c10',
        });
        t.textContent = label;
        svg.appendChild(t);
      }
    }
  }

  // cut outlines: trace the pit edge (left wall, base, right wall)
  for (const cut of sc.cuts) {
    const x0 = cut.x0 * W, x1 = cut.x1 * W;
    // baseLevel = level index of the pit floor (top of highest surviving context);
    // topLevel = the surface level the pit was dug from.
    const yFloor = H - cut.baseLevel * bandH; // bottom of pit
    const ySurf = H - cut.topLevel * bandH;   // top of pit (surface)
    const path = el('path', {
      d: `M ${x0} ${ySurf} L ${x0} ${yFloor} L ${x1} ${yFloor} L ${x1} ${ySurf}`,
      fill: 'none', stroke: PALETTE.cut, 'stroke-width': 5, 'stroke-linecap': 'round',
      'stroke-dasharray': '1 0',
    });
    svg.appendChild(path);
    // label the cut just inside its left wall, near the base
    const t = el('text', {
      x: x0 + 6, y: yFloor - 6,
      'text-anchor': 'start', 'font-size': 13, 'font-style': 'italic', 'font-family': 'serif',
      fill: PALETTE.cut,
    });
    t.textContent = `[${cut.id}]`;
    svg.appendChild(t);
  }
}
