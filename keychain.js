// Turns a name + design into stacked 2D layers, then into one watertight mesh.
// All lengths are millimetres; Clipper works on integers, so points are scaled by S.
(function (root) {
  const C = root.ClipperLib, S = 1000, NZ = C.PolyFillType.pftNonZero, CT = C.ClipType;

  // ---------- 2D helpers ----------
  function bool(type, a, b, tree) {
    const c = new C.Clipper();
    c.StrictlySimple = true; c.PreserveCollinear = true;
    if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true);
    if (b && b.length) c.AddPaths(b, C.PolyType.ptClip, true);
    const out = tree ? new C.PolyTree() : [];
    c.Execute(type, out, NZ, NZ);
    return out;
  }
  const union = (...p) => bool(CT.ctUnion, p.flat());
  const minus = (a, b) => bool(CT.ctDifference, a, b);
  const and = (a, b) => bool(CT.ctIntersection, a, b);
  function grow(p, d) {
    const o = new C.ClipperOffset(4, 0.02 * S), out = [];
    o.AddPaths(p, C.JoinType.jtRound, C.EndType.etClosedPolygon);
    o.Execute(out, d * S);
    return out;
  }
  const solid = p => union(p).filter(q => C.Clipper.Orientation(q)); // drop the holes
  const area = p => p.reduce((s, q) => s + C.Clipper.Area(q), 0) / S / S;
  function box(p) {
    let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12;
    for (const q of p) for (const v of q) { x0 = Math.min(x0, v.X); x1 = Math.max(x1, v.X); y0 = Math.min(y0, v.Y); y1 = Math.max(y1, v.Y); }
    return { x0: x0 / S, y0: y0 / S, x1: x1 / S, y1: y1 / S, w: (x1 - x0) / S, h: (y1 - y0) / S, cx: (x0 + x1) / 2 / S, cy: (y0 + y1) / 2 / S };
  }
  const poly = pts => [pts.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }))];
  const move = (p, dx, dy, k = 1) => p.map(q => q.map(v => ({ X: Math.round(v.X * k + dx * S), Y: Math.round(v.Y * k + dy * S) })));
  function circle(x, y, r, n = 72) {
    return poly(Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]));
  }
  const rect = (x0, y0, x1, y1) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  const rrect = (x0, y0, x1, y1, r) => grow(rect(x0 + r, y0 + r, x1 - r, y1 - r), r);
  const ring = (p, inset, w) => minus(grow(p, -inset), grow(p, -inset - w));

  // ---------- lettering ----------
  function outline(font, text) {
    const size = 100, path = font.getPath(text, 0, 0, size), out = [];
    let cur = [], x = 0, y = 0;
    const add = (a, b) => { cur.push([a, -b]); x = a; y = b; };
    for (const c of path.commands) {
      if (c.type === 'M') { if (cur.length > 2) out.push(cur); cur = []; add(c.x, c.y); }
      else if (c.type === 'L') add(c.x, c.y);
      else if (c.type === 'Z') { if (cur.length > 2) out.push(cur); cur = []; }
      else {
        const x0 = x, y0 = y, n = c.type === 'Q' ? 8 : 10;
        for (let i = 1; i <= n; i++) {
          const t = i / n, u = 1 - t;
          if (c.type === 'Q') add(u * u * x0 + 2 * u * t * c.x1 + t * t * c.x, u * u * y0 + 2 * u * t * c.y1 + t * t * c.y);
          else add(u ** 3 * x0 + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, u ** 3 * y0 + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y);
        }
      }
    }
    if (cur.length > 2) out.push(cur);
    return union(out.flatMap(poly));
  }
  const capOf = font => font._cap || (font._cap = box(outline(font, 'H')).h);
  const tidy = p => union(C.Clipper.CleanPolygons(p, 0.015 * S).filter(q => q.length > 2));
  function letters(font, text, cap) { // sized by capital height, centred on 0,0
    const k = cap / capOf(font), raw = outline(font, text), b = box(raw);
    return tidy(move(raw, -b.cx * k, -b.cy * k, k));
  }
  function fitted(font, text, w, h) { // sized to fill a w × h box, centred on 0,0
    const raw = outline(font, text), b = box(raw), k = Math.min(w / b.w, h / b.h);
    return tidy(move(raw, -b.cx * k, -b.cy * k, k));
  }

  // ---------- pieces ----------
  // One connected backing around the letters, however far apart they are.
  function backing(text, d) {
    let p;
    for (let gap = 1; gap < 12; gap += 1.5) {
      p = solid(grow(solid(grow(text, d + gap)), -gap));
      if (p.length === 1) return p;
    }
    const b = box(p);
    return solid(union(p, rect(b.x0 + 1, b.cy - 1.5, b.x1 - 1, b.cy + 1.5)));
  }
  // Ring tab on the left side of a name-shaped base, kept clear of the raised parts.
  function leftTab(base, raised, hole) {
    const b = box(base), R = hole / 2 + 2.4;
    let best = null;
    for (let f = 0.3; f <= 0.701; f += 0.05) {
      const y = b.y0 + b.h * f, x = box(and(base, rect(b.x0 - 1, y - 0.5, b.x1 + 1, y + 0.5))).x0;
      const cost = x - b.x0 + Math.abs(f - 0.5) * 2;
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    let cx = best.x - hole / 2 + 1;
    const cy = best.y;
    while (and(raised, circle(cx, cy, hole / 2 + 0.9)).length) cx -= 0.4;
    return { tab: union(circle(cx, cy, R), rect(cx, cy - R * 0.8, best.x + 2, cy + R * 0.8)), hole: circle(cx, cy, hole / 2) };
  }
  const withTab = (base, t) => minus(solid(union(base, t.tab)), t.hole);

  // ---------- designs: each returns nested regions, lowest first ----------
  // kind 'name' = size is the capital-letter height; 'shape' = size is the overall width.
  const DESIGNS = [
    { id: 'outline', label: 'Outline', kind: 'name', build(o) {
      const t = letters(o.font, o.name, o.size), b = backing(t, 2.8);
      return [withTab(b, leftTab(b, t, o.hole)), t];
    } },
    { id: 'stacked', label: 'Stacked', kind: 'name', build(o) {
      const t = letters(o.font, o.name, o.size), mid = backing(t, 1.8), b = backing(mid, 2.4);
      return [withTab(b, leftTab(b, mid, o.hole)), mid, t];
    } },
    { id: 'tag', label: 'Tag', kind: 'name', build(o) {
      const t = letters(o.font, o.name, o.size), b = box(t), pad = 4.6, x0 = b.x0 - pad - o.hole - 2.4;
      const h = Math.max(b.h / 2 + pad, o.hole / 2 + 4.4);
      const s = rrect(x0, -h, b.x1 + pad, h, Math.min(5, h * 0.6)), hole = circle(x0 + 3.8 + o.hole / 2, 0, o.hole / 2);
      return [minus(s, hole), union(t, ring(s, 0.9, 1.2))];
    } },
    { id: 'engraved', label: 'Engraved', kind: 'name', build(o) {
      const t = letters(o.font, o.name, o.size), b = box(t), h = Math.max(b.h / 2 + 3, o.hole / 2 + 3);
      const x0 = b.x0 - h * 0.45 - o.hole - 3, s = rrect(x0, -h, b.x1 + h * 0.45 + 1.5, h, h * 0.98);
      const base = minus(s, circle(x0 + 2.8 + o.hole / 2, 0, o.hole / 2));
      return [base, minus(base, t)];
    } },
    { id: 'ticket', label: 'Ticket', kind: 'name', build(o) {
      const t = letters(o.font, o.name, o.size), b = box(t), h = Math.max(b.h / 2 + 4, o.hole / 2 + 4);
      const px = b.x0 - 3.6, x0 = px - o.hole - 5.5, x1 = b.x1 + 5;
      let s = rrect(x0, -h, x1, h, 1.5);
      const n = Math.max(2, Math.round(2 * h / 4.4)), step = 2 * h / n, bite = [];
      for (let i = 0; i < n; i++) bite.push(...circle(x1 + 0.3, -h + step * (i + 0.5), step * 0.33, 32));
      s = minus(s, union(circle(px, h + 0.4, 2, 40), circle(px, -h - 0.4, 2, 40), bite));
      const dash = [];
      for (let y = -h + 3; y <= h - 4; y += 2.7) dash.push(...rect(px - 0.5, y, px + 0.5, y + 1.5));
      return [minus(s, circle((x0 + px) / 2 - 0.3, 0, o.hole / 2)), union(t, and(dash, grow(s, -0.8)))];
    } },
    { id: 'bone', label: 'Bone', kind: 'name', build(o) {
      const t = letters(o.font, o.name, o.size), b = box(t), h = Math.max(b.h / 2 + 3, 5), r = Math.max(h * 0.72, o.hole / 2 + 2.6);
      const x0 = b.x0 - r * 0.55 - o.hole / 2, x1 = b.x1 + r * 0.55, y = h - r * 0.12;
      const raw = union(rect(x0, -h, x1, h), circle(x0, y, r), circle(x0, -y, r), circle(x1, y, r), circle(x1, -y, r));
      const s = solid(grow(grow(raw, 1.2), -1.2));
      return [minus(s, circle(x0 - r * 0.2, y * 0.95, o.hole / 2)), t];
    } },
    { id: 'heart', label: 'Heart', kind: 'shape', build(o) {
      const pts = [];
      for (let i = 0; i < 140; i++) {
        const a = i / 140 * 2 * Math.PI;
        pts.push([16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)]);
      }
      const k = o.size / 32, s = solid(grow(move(poly(pts), 0, 0, k), 0.01)), c = 5 * k, R = o.hole / 2 + 2.4;
      const cy = c + o.hole / 2 + 1.6, t = { tab: circle(0, cy, R), hole: circle(0, cy, o.hole / 2) };
      const text = move(fitted(o.font, o.name, 23.5 * k, 8.5 * k), 0, 0.6 * k);
      const rim = minus(ring(s, 1, 1.3), circle(0, cy, o.hole / 2 + 1));
      return [withTab(s, t), union(text, rim)];
    } },
    { id: 'gear', label: 'Gear', kind: 'shape', build(o) {
      const R = o.size / 2, r = R * 0.86, n = 14, pts = [];
      for (let i = 0; i < n; i++) for (const [f, q] of [[-0.29, r], [-0.17, R], [0.17, R], [0.29, r]]) {
        const a = (i + f) / n * 2 * Math.PI; pts.push([q * Math.cos(a), q * Math.sin(a)]);
      }
      const s = solid(union(circle(0, 0, r, 120), poly(pts))), inner = r - 3.2;
      const hy = inner - o.hole / 2 - 1.2;
      const text = fitted(o.font, o.name, inner * 1.74, Math.min(inner * 0.8, 2 * (hy - o.hole / 2 - 1.2)));
      return [minus(s, circle(0, hy, o.hole / 2)), union(text, minus(circle(0, 0, r - 1.2, 120), circle(0, 0, inner, 120)))];
    } },
    { id: 'coin', label: 'Initial coin', kind: 'shape', build(o) {
      const R = o.size / 2, s = circle(0, 0, R, 120), cy = R + o.hole / 2 + 0.6;
      const big = move(fitted(o.font, Array.from(o.name)[0].toUpperCase(), R * 1.1, R * 0.86), 0, R * 0.32);
      const text = move(fitted(o.font, o.name, R * 1.34, R * 0.4), 0, -R * 0.42);
      const t = { tab: union(circle(0, cy, o.hole / 2 + 2.4), rect(-o.hole / 2 - 1.4, R - 2, o.hole / 2 + 1.4, cy)), hole: circle(0, cy, o.hole / 2) };
      return [withTab(s, t), union(big, text, minus(circle(0, 0, R - 1, 120), circle(0, 0, R - 2.3, 120)))];
    } },
  ];

  // ---------- public ----------
  function build(o) { // o: {design, font, name, size, hole, base, raise}
    const d = DESIGNS.find(x => x.id === o.design), made = d.build(o), layers = [];
    // Merge points a few microns apart; the engraved design shares edges between layers, so it stays as made.
    const regions = o.design === 'engraved' ? made : made.map(tidy);
    let z = 0;
    regions.forEach((p, i) => {
      // sunk names: the floor is thinner so the total stays equal to base thickness + raise
      const h = i === 0 ? o.base : o.raise;
      layers.push({ p, z0: z, z1: z + h }); z += h;
    });
    const b = box(regions[0]), top = regions[regions.length - 1];
    // Strokes that a 0.4 mm nozzle cannot lay down disappear when shrunk and regrown.
    const letter = o.design === 'engraved' ? minus(regions[0], top) : top, kept = area(and(letter, grow(grow(letter, -0.22), 0.23)));
    return { layers, w: b.w, h: b.h, t: z, box: b, thin: 1 - kept / Math.max(area(letter), 1e-6), volume: layers.reduce((s, l) => s + area(l.p) * (l.z1 - l.z0), 0) };
  }

  function cap(p, z, up, out) {
    const parts = C.JS.PolyTreeToExPolygons(bool(CT.ctUnion, p, null, true));
    for (const e of parts) {
      const flat = [], holes = [];
      for (const v of e.outer) flat.push(v.X / S, v.Y / S);
      for (const h of e.holes) { holes.push(flat.length / 2); for (const v of h) flat.push(v.X / S, v.Y / S); }
      // earcut drops points lying exactly on a straight edge, which would leave cracks against the
      // walls. A hair of wobble, used only for choosing triangles, keeps every point.
      const wob = flat.map((v, i) => v + Math.sin(i * 12.9898 + 1) * 2e-6), idx = root.earcut(wob, holes);
      for (let i = 0; i < idx.length; i += 3) {
        const t = [idx[i], idx[i + 1], idx[i + 2]], [a, b, c] = t.map(j => [wob[2 * j], wob[2 * j + 1]]);
        const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) > 0;
        if (ccw !== up) t.reverse();
        for (const j of t) out.push(flat[2 * j], flat[2 * j + 1], z);
      }
    }
  }
  // One triangle list per layer; together they form a single closed surface.
  function mesh(model) {
    return model.layers.map((l, i) => {
      const out = [], next = model.layers[i + 1];
      if (i === 0) cap(l.p, l.z0, false, out);
      cap(next ? minus(l.p, next.p) : l.p, l.z1, true, out);
      for (const q of union(l.p)) for (let j = 0; j < q.length; j++) { // outer rings run anticlockwise, holes clockwise
        const a = q[j], b = q[(j + 1) % q.length], ax = a.X / S, ay = a.Y / S, bx = b.X / S, by = b.Y / S;
        out.push(ax, ay, l.z0, bx, by, l.z0, bx, by, l.z1, ax, ay, l.z0, bx, by, l.z1, ax, ay, l.z1);
      }
      return new Float32Array(out);
    });
  }
  function stl(model) { // binary STL, sitting on the bed with its corner at 0,0
    const parts = model.parts || mesh(model), n = parts.reduce((s, a) => s + a.length / 9, 0), buf = new ArrayBuffer(84 + n * 50), d = new DataView(buf);
    'Name keychain, millimetres'.split('').forEach((c, i) => d.setUint8(i, c.charCodeAt(0)));
    d.setUint32(80, n, true);
    let o = 84;
    for (const a of parts) for (let i = 0; i < a.length; i += 9) {
      const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, m = Math.hypot(nx, ny, nz) || 1;
      for (const v of [nx / m, ny / m, nz / m]) { d.setFloat32(o, v, true); o += 4; }
      for (let j = 0; j < 9; j += 3) {
        d.setFloat32(o, a[i + j] - model.box.x0, true); d.setFloat32(o + 4, a[i + j + 1] - model.box.y0, true); d.setFloat32(o + 8, a[i + j + 2], true); o += 12;
      }
      o += 2;
    }
    return buf;
  }
  // Every edge must be used by exactly two triangles, in opposite directions.
  function closed(parts) {
    const seen = new Map(), key = (a, i) => Math.round(a[i] * S) + ',' + Math.round(a[i + 1] * S) + ',' + Math.round(a[i + 2] * S);
    for (const a of parts) for (let i = 0; i < a.length; i += 9) {
      const k = [key(a, i), key(a, i + 3), key(a, i + 6)];
      for (let j = 0; j < 3; j++) {
        const p = k[j], q = k[(j + 1) % 3], e = p < q ? p + '|' + q : q + '|' + p, r = seen.get(e) || [0, 0];
        r[p < q ? 0 : 1]++; seen.set(e, r);
      }
    }
    for (const [x, y] of seen.values()) if (x !== 1 || y !== 1) return false;
    return true;
  }
  // Build and check; if rounding ever leaves a crack, a 0.2% size change clears it.
  function make(o) {
    let m;
    for (let i = 0; i < 12; i++) {
      m = build({ ...o, size: o.size * (1 + i * 0.002) });
      m.parts = mesh(m);
      if ((m.ok = closed(m.parts))) break;
    }
    return m;
  }
  // Any pile of flat regions as a printable part: [{p, z0, z1}], each inside the one below.
  function stack(layers) {
    layers = layers.map(l => ({ ...l, p: tidy(l.p) }));
    const parts = mesh({ layers });
    return { layers, parts, box: box(layers[0].p), ok: closed(parts), volume: layers.reduce((s, l) => s + area(l.p) * (l.z1 - l.z0), 0) };
  }
  const svgPath = p => p.map(q => 'M' + q.map(v => (v.X / S).toFixed(2) + ' ' + (-v.Y / S).toFixed(2)).join('L') + 'Z').join('');
  const missing = (font, name) => [...new Set(Array.from(name))].filter(c => c !== ' ' && font.charToGlyphIndex(c) < 1);

  root.Keychain = { util: { union, outline, box, poly, grow, minus, circle, rect, solid }, DESIGNS, build, make, stack, stl, svgPath, missing };
})(typeof window === 'undefined' ? globalThis : window);
