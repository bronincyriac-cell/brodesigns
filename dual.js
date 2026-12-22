// Dual-name illusion: each block reads as one letter from the left and another from the right.
// A letter pair is the overlap of two extruded letters at right angles. Cut horizontally, that
// overlap is always a set of rectangles (spans of letter A × spans of letter B), so the block is
// built slab by slab in whole microns and closes exactly, with no 3D boolean library.
(function (root) {
  const K = root.Keychain, C = root.ClipperLib, S = 1000, Q = Math.SQRT1_2, SINK = 0.5;
  const { union, outline, box, poly, grow, minus, circle, rect, solid } = K.util;

  function heart() {
    const p = [];
    for (let i = 0; i < 64; i++) { const a = i / 64 * 2 * Math.PI; p.push([16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)]); }
    return union(union(poly(p)), rect(-5.5, -19, 5.5, -9)); // a foot, so it stands on more than its tip
  }
  // One letter, stretched to the full height, centred across, with heights snapped to 0.04 mm.
  function glyph(font, ch, w, h) {
    const raw = ch === '♥' ? heart() : outline(font, ch), b = box(raw), ref = box(outline(font, 'H')).w;
    const wide = ch === '♥' ? w : w * Math.min(1, Math.max(0.42, b.w / ref)), kx = wide / b.w, ky = h / b.h;
    const p = raw.map(q => q.map(v => ({ X: Math.round((v.X / S - b.cx) * kx * S), Y: Math.round((v.Y / S - b.y0) * ky * 25) * 40 })));
    return union(C.Clipper.CleanPolygons(p, 20).filter(q => q.length > 2));
  }
  // Solid spans of a letter between two heights: [left at za, left at zb, right at za, right at zb]
  function spans(p, za, zb) {
    const mid = (za + zb) / 2, hit = [];
    for (const q of p) for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length];
      if (Math.min(a.Y, b.Y) >= mid || Math.max(a.Y, b.Y) <= mid) continue;
      const at = z => z === a.Y ? a.X : z === b.Y ? b.X : a.X + (b.X - a.X) * (z - a.Y) / (b.Y - a.Y);
      hit.push([at(mid), Math.round(at(za)), Math.round(at(zb))]);
    }
    hit.sort((m, n) => m[0] - n[0]);
    const out = [];
    for (let i = 0; i + 1 < hit.length; i += 2) out.push([hit[i][1], hit[i][2], Math.max(hit[i][1], hit[i + 1][1]), Math.max(hit[i][2], hit[i + 1][2])]);
    return out;
  }
  const uniq = a => [...new Set(a)].sort((x, y) => x - y);

  // Emits triangles for one block at x = cx; returns its footprint rectangles and any letter area lost (mm²).
  function block(A, B, cx, z0, cut, out) {
    const pt = (u, v, z) => [cx + (u + v) * Q / S, (v - u) * Q / S, z0 + (z - cut) / S];
    const same = (p, q) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
    const tri = (a, b, c, flip) => { if (same(a, b) || same(b, c) || same(a, c)) return; if (flip) [b, c] = [c, b]; out.push(...pt(...a), ...pt(...b), ...pt(...c)); };
    const zs = uniq([cut, ...A.flat().map(v => v.Y), ...B.flat().map(v => v.Y)]).filter(z => z >= cut);
    const slabs = zs.slice(1).map((zb, i) => ({ za: zs[i], zb, U: spans(A, zs[i], zb), V: spans(B, zs[i], zb) }));
    // Find parts that hang in the air: follow overlaps from slab to slab and see what reaches the base.
    const parent = [], find = i => { while (parent[i] !== i) i = parent[i]; return i; };
    let prev = [];
    for (const s of slabs) {
      s.R = [];
      for (const u of s.U) for (const v of s.V) {
        const id = parent.length; parent.push(id); s.R.push({ id, u, v });
        for (const p of prev) if (Math.min(p.u[3], u[2]) - Math.max(p.u[1], u[0]) > 150 && Math.min(p.v[3], v[2]) - Math.max(p.v[1], v[0]) > 150) parent[find(p.id)] = find(id);
      }
      prev = s.R;
    }
    // Leave those parts out. Mostly another part of the block already fills both views there;
    // where it doesn't, count the missing area so the page can say so.
    const held = new Set(slabs[0].R.map(r => find(r.id)));
    let lost = 0;
    for (const s of slabs) {
      s.R = s.R.filter(r => held.has(find(r.id)));
      for (const k of ['u', 'v']) for (const q of s[k.toUpperCase()]) if (!s.R.some(r => r[k] === q)) lost += (q[2] - q[0] + q[3] - q[1]) / 2 * (s.zb - s.za) / 1e6;
    }
    const at = (s, e) => s ? s.R.map(r => [r.u[e], r.u[e + 2], r.v[e], r.v[e + 2]]) : [];
    // Heights where the outline jumps get a small grid, so that everything meeting there shares points.
    const grids = zs.map((z, i) => {
      if (!i) return null;
      const lo = at(slabs[i - 1], 1), hi = at(slabs[i], 0);
      if (JSON.stringify(lo) === JSON.stringify(hi)) return null;
      const all = [...lo, ...hi], g = { U: uniq(all.flatMap(r => [r[0], r[1]])), V: uniq(all.flatMap(r => [r[2], r[3]])) };
      const has = (s, u, v) => s.some(r => r[0] < u && u < r[1] && r[2] < v && v < r[3]);
      for (let a = 0; a + 1 < g.U.length; a++) for (let b = 0; b + 1 < g.V.length; b++) {
        const [u0, u1, v0, v1] = [g.U[a], g.U[a + 1], g.V[b], g.V[b + 1]], l = has(lo, (u0 + u1) / 2, (v0 + v1) / 2), h = has(hi, (u0 + u1) / 2, (v0 + v1) / 2);
        if (l === h) continue;
        tri([u0, v0, z], [u1, v0, z], [u1, v1, z], h); tri([u0, v0, z], [u1, v1, z], [u0, v1, z], h);
      }
      return g;
    });
    const cuts = (a, b, g) => g ? [a, ...g.filter(x => x > a && x < b), b] : [a, b];
    const strip = (lo, hi, P, flip) => { // two parallel rows of points joined into triangles
      let i = 0, j = 0;
      while (i < lo.length - 1 || j < hi.length - 1) {
        const left = i < lo.length - 1 && (j === hi.length - 1 || (i + 1) / lo.length <= (j + 1) / hi.length);
        if (left) { tri(P(lo[i], 0), P(lo[i + 1], 0), P(hi[j], 1), flip); i++; } else { tri(P(lo[i], 0), P(hi[j + 1], 1), P(hi[j], 1), flip); j++; }
      }
    };
    slabs.forEach((s, i) => {
      const gl = grids[i], gh = grids[i + 1], z = [s.za, s.zb];
      for (const { u: [u0, U0, u1, U1], v: [v0, V0, v1, V1] } of s.R) {
        const us = [u0, U0], ue = [u1, U1], vs = [v0, V0], ve = [v1, V1];
        strip(cuts(v0, v1, gl && gl.V), cuts(V0, V1, gh && gh.V), (v, e) => [us[e], v, z[e]], true);
        strip(cuts(v0, v1, gl && gl.V), cuts(V0, V1, gh && gh.V), (v, e) => [ue[e], v, z[e]], false);
        strip(cuts(u0, u1, gl && gl.U), cuts(U0, U1, gh && gh.U), (u, e) => [u, vs[e], z[e]], false);
        strip(cuts(u0, u1, gl && gl.U), cuts(U0, U1, gh && gh.U), (u, e) => [u, ve[e], z[e]], true);
      }
    });
    const feet = at(slabs[0], 0).filter(r => r[1] > r[0] && r[3] > r[2]).map(([a, b, c, d]) => [[a, c], [b, c], [b, d], [a, d]].map(([u, v]) => pt(u, v, cut)));
    return { feet, lost };
  }

  const clean = s => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/\s+/g, '');
  const bad = s => [...new Set(Array.from(clean(s)).filter(c => !/[A-Z0-9♥]/.test(c)))];
  function pairs(a, b) { // the shorter name is filled up with hearts
    const A = Array.from(clean(a)), B = Array.from(clean(b)), n = Math.max(A.length, B.length);
    return [A, B].map(x => [...x, ...Array(n - x.length).fill('♥')]);
  }

  function build(o) { // {a, b, font, size, base, ring, hole}
    const [A, B] = pairs(o.a, o.b), n = A.length, h = o.size + SINK, w = o.size * 0.72, step = w * Math.SQRT2 * 1.035, cut = SINK * S;
    const letters = [], feet = [], cache = {}, g = c => cache[c] || (cache[c] = glyph(o.font, c, w, h));
    const gaps = [];
    for (let i = 0; i < n; i++) { const r = block(g(A[i]), g(B[i]), (i - (n - 1) / 2) * step, o.base, cut, letters); feet.push(...r.feet); if (r.lost > 0.004 * o.size * o.size) gaps.push(A[i] + B[i]); }
    const X = n * step / 2 + 1.2, Y = w * Q + 1.8, R = o.hole / 2 + 2.6;
    let plate = grow(rect(-X + 3, -Y + 3, X - 3, Y - 3), 3);
    if (o.ring) { const cx = -X - o.hole / 2 - 0.4; plate = minus(solid(union(plate, circle(cx, 0, R), rect(cx, -R, -X + 1, R))), circle(cx, 0, o.hole / 2)); }
    const base = [];
    const cap = (holes, z, up) => {
      const outer = plate.find(q => C.Clipper.Orientation(q)), rings = [outer, ...plate.filter(q => q !== outer)].map(q => q.map(v => [v.X / S, v.Y / S])).concat(holes);
      const flat = [], at = [];
      for (const r of rings) { if (flat.length) at.push(flat.length / 2); for (const [x, y] of r) flat.push(x, y); }
      const wob = flat.map((v, i) => v + Math.sin(i * 12.9898 + 1) * 2e-6), idx = root.earcut(wob, at);
      for (let i = 0; i < idx.length; i += 3) {
        const t = [idx[i], idx[i + 1], idx[i + 2]], [a, b, c] = t.map(j => [wob[2 * j], wob[2 * j + 1]]);
        if (((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) > 0) !== up) t.reverse();
        for (const j of t) base.push(flat[2 * j], flat[2 * j + 1], z);
      }
    };
    cap([], 0, false); cap(feet, o.base, true);
    for (const q of plate) q.forEach((a, j) => {
      const b = q[(j + 1) % q.length], [x, y, X2, Y2] = [a.X / S, a.Y / S, b.X / S, b.Y / S];
      base.push(x, y, 0, X2, Y2, 0, X2, Y2, o.base, x, y, 0, X2, Y2, o.base, x, y, o.base);
    });
    const bx = box(plate), parts = [new Float32Array(base), new Float32Array(letters)];
    let vol = 0;
    for (const p of [base, letters]) for (let i = 0; i < p.length; i += 9) vol += (p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])) / 6;
    return { parts, box: bx, w: bx.w, h: bx.h, t: o.base + o.size, volume: vol, gaps, names: [A.join(''), B.join('')], ok: balanced([base, letters]) };
  }
  // Closed surface: every edge is walked the same number of times in each direction.
  function balanced(parts) {
    const m = new Map(), k = (a, i) => Math.round(a[i] * 5000) + ',' + Math.round(a[i + 1] * 5000) + ',' + Math.round(a[i + 2] * 5000);
    for (const a of parts) for (let i = 0; i < a.length; i += 9) {
      const v = [k(a, i), k(a, i + 3), k(a, i + 6)];
      for (let j = 0; j < 3; j++) { const p = v[j], q = v[(j + 1) % 3]; if (p === q) continue; const e = p < q ? p + '|' + q : q + '|' + p; m.set(e, (m.get(e) || 0) + (p < q ? 1 : -1)); }
    }
    for (const c of m.values()) if (c) return false;
    return true;
  }
  root.DualName = { build, pairs, clean, bad };
})(typeof window === 'undefined' ? globalThis : window);
