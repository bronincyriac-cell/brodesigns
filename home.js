// Home page: your name, printed layer by layer in changing filament colours, and three products that turn as you scroll.
{
const $ = id => document.getElementById(id), K = window.Keychain, D2 = window.DualName, LT = window.Litho, KEY = 'keychain-maker-1';
const link = h => (window.BRO_PAGES || {})[h] || h; // separate pages when hosted, tabs when not
const still = matchMedia('(prefers-reduced-motion: reduce)');
const font = id => { const c = window.fontCache = window.fontCache || {}; return c[id] || (c[id] = opentype.parse(Uint8Array.from(atob(FONTS.find(f => f.id === id).data), x => x.charCodeAt(0)).buffer)); };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
const homeOn = () => document.body.classList.contains('home');
let fil = Studio.FILAMENTS[0]; // the chosen filament colours the whole page
let name = load().name || 'Aarav';
$('hname').value = name;
const good = s => { const t = s.trim().replace(/\s+/g, ' '); return t && !K.missing(font('lilita'), t).length ? t : ''; };

// ---------- nine designs with the typed name ----------
function strip() {
  const n = good(name); if (!n) return;
  const light = fil[0] === 'Lime', c = [fil[1], light ? '#1d1a2b' : '#ffffff'];
  $('strip').querySelectorAll('a').forEach((a, i) => {
    const d = K.DESIGNS[i], m = K.build({ design: d.id, font: font('lilita'), name: n, size: d.kind === 'name' ? 13 : 45, hole: 4.5, base: 2.4, raise: 1.2 });
    const fill = d.id === 'engraved' ? [c[1], c[0]] : [c[0], c[1], c[0]];
    a.firstElementChild.innerHTML = `<svg viewBox="${m.box.x0} ${-m.box.y1} ${m.box.w} ${m.box.h}" aria-hidden="true">${m.layers.map((l, j) => `<path fill-rule="evenodd" fill="${fill[j]}" d="${K.svgPath(l.p)}"/>`).join('')}</svg>`;
  });
}
$('strip').innerHTML = K.DESIGNS.map(d => `<a href="${link('#keychain')}" data-design="${d.id}"><span></span><b>${d.label}</b></a>`).join('');
const send = extra => { // hand the name and design over to the product page
  const s = load(), n = good(name); if (n) { s.name = n; s.d = { ...s.d, a: n.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 10) }; }
  extra = { c0: fil[2], c1: fil[0] === 'Lime' ? 1 : 2, ...extra }; Object.assign(s, extra); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  dispatchEvent(new CustomEvent('bro:set', { detail: { name: s.name, a: s.d && s.d.a, ...extra } }));
};
$('home').addEventListener('click', e => { const a = e.target.closest('a'); if (a) send(a.dataset.design ? { design: a.dataset.design } : {}); });

// ---------- 3D ----------
let hero = null;
try {
  const T = THREE, r = new T.WebGLRenderer({ antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.localClippingEnabled = true; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; const env = Studio.setup(T, r);
  $('heroView').append(r.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 0.1, 200), turn = new T.Group(), sun = new T.DirectionalLight(0xffffff, 0.62);
  sun.position.set(-4, 8, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 9; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  scene.add(sun, turn);
  const plane = new T.Plane(new T.Vector3(0, -1, 0), 99);
  const mat = Studio.plastic(T, env, fil[1], { axis: 'y', layer: 0.022, light: 0.58, more: { side: T.DoubleSide, clippingPlanes: [plane], clipShadows: true } });
  const bed = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ opacity: 0.17 })), sh = new T.Shape([[0, 0], [0.23, 0.4], [0, 0.275], [-0.23, 0.4]].map(p => new T.Vector2(...p)));
  const tip = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.16, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 }), Studio.plastic(T, env, '#ffffff'));
  bed.rotation.x = -Math.PI / 2; bed.receiveShadow = true; tip.castShadow = true; scene.add(bed); turn.add(tip);
  let word = null, w = 1, h = 1, depth = 0.42, t0 = 0, took = 2400, raf = 0, yaw = -0.3, aim = -0.3, pitch = 0.16, hold = null;
  const set = text => {
    const { outline, box } = K.util, S = 1000, raw = outline(font('lilita'), text), cap = box(outline(font('lilita'), 'H')).h, b = box(raw), k = 1 / cap;
    const p = raw.map(q => q.map(v => ({ X: Math.round((v.X / S - b.cx) * k * 20 * S), Y: Math.round((v.Y / S - b.y0) * k * 20 * S) }))); // 20 units per capital, for clean rounding
    const a = K.stack([{ p, z0: 0, z1: depth * 20 }]).parts[0], pos = new Float32Array(a.length), uv = new Float32Array(a.length / 3 * 2);
    w = b.w * k; h = b.h * k;
    for (let i = 0, j = 0; i < a.length; i += 3) { pos[i] = a[i] / 20; pos[i + 1] = a[i + 1] / 20; pos[i + 2] = a[i + 2] / 20 - depth / 2; uv[j++] = 0.5; uv[j++] = Math.min(0.999, pos[i + 1] / h); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.computeVertexNormals();
    if (word) { turn.remove(word); word.geometry.dispose(); }
    word = new T.Mesh(g, mat); word.castShadow = word.receiveShadow = true; turn.add(word);
  };
  const frame = now => {
    raf = 0; if (!homeOn()) return;
    const W = $('heroView').clientWidth, H = $('heroView').clientHeight; if (!W || !H) return;
    const t = still.matches ? 1 : Math.min(1, (now - t0) / took), top = t * h;
    if (r.domElement.width !== Math.round(W * r.getPixelRatio()) || r.domElement.height !== Math.round(H * r.getPixelRatio())) r.setSize(W, H, false);
    cam.aspect = W / H;
    const half = Math.tan(12 * Math.PI / 180), slim = W < 700, room = slim ? 0.3 : 0.36; // space between the headline and the controls
    const dist = Math.max((w + 0.3) / 2 / (half * cam.aspect * (slim ? 0.88 : 0.7)), (h + 0.2) / 2 / (half * room)) + 0.6;
    cam.setViewOffset(W, H, 0, slim ? -H * 0.005 : -H * 0.075, W, H);
    cam.position.set(0, h / 2 + Math.sin(pitch) * dist, Math.cos(pitch) * dist); cam.lookAt(0, h / 2, 0); cam.updateProjectionMatrix();
    yaw += (aim - yaw) * 0.09; turn.rotation.y = yaw; turn.updateMatrixWorld();
    plane.constant = t >= 1 ? 99 : top; // everything above the nozzle is not printed yet
    tip.visible = t < 1; tip.position.set(Math.sin(now / 95) * w * 0.46, top + 0.02, -0.08);
    r.render(scene, cam);
    if (t < 1 || Math.abs(aim - yaw) > 0.002) raf = requestAnimationFrame(frame);
  };
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const print = ms => { const n = good(name); if (!n) return; set(n); took = ms; t0 = performance.now(); go(); };
  const el = $('heroView');
  el.addEventListener('pointerdown', e => { hold = [e.clientX, aim]; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (hold) aim = hold[1] + (e.clientX - hold[0]) * 0.008; else if (e.pointerType === 'mouse') aim = (e.clientX / innerWidth - 0.5) * 1.1; go(); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { hold = null; });
  hero = { print, go, paint: () => { mat.color.copy(Studio.colour(T, fil[1])); go(); } }; new ResizeObserver(go).observe(el);

  // ---------- products: one shared renderer, copied into each block ----------
  const r2 = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), env2 = Studio.setup(T, r2), s2 = new T.Scene(), c2 = new T.PerspectiveCamera(22, 1.25, 1, 4000), key = new T.DirectionalLight(0xffffff, 0.62);
  r2.setSize(900, 720, false); key.position.set(-40, 80, 120); s2.add(key);
  const items = {};
  const piece = (parts, cols, box, t, glow) => {
    const g = new T.Group(), inner = new T.Group(); g.add(inner);
    parts.forEach((p, i) => {
      const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(p, 3)); b.computeVertexNormals();
      const on = glow && !i; if (on) b.setAttribute('color', new T.BufferAttribute(Studio.glow(glow), 3));
      inner.add(new T.Mesh(b, on ? new T.MeshBasicMaterial({ vertexColors: true }) : Studio.plastic(T, env2, cols[i], { layer: glow && i < 2 ? 0 : 0.28, light: glow ? 0.3 : 0.56 })));
    });
    inner.position.set(-box.cx, -box.cy, -t / 2); return g;
  };
  const sizeOf = {}, put = (id, g, w, h) => { if (items[id]) { s2.remove(items[id]); items[id].traverse(o => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } }); } items[id] = g; sizeOf[id] = [w, h]; g.visible = false; s2.add(g); };
  const makeItems = () => {
    const n = good(name) || 'Aarav', k = K.make({ design: 'outline', font: font('lilita'), name: n, size: 13, hole: 4.5, base: 3, raise: 1.8 });
    put('key', piece(k.parts, [fil[1], fil[0] === 'Lime' ? '#1d1a2b' : '#ffffff'], k.box, k.t), k.w, k.h * 1.2);
    const a = D2.clean(n).replace(/[^A-Z0-9]/g, '').slice(0, 7) || 'AARAV', d = D2.build({ a, b: a === 'MEERA' ? 'AARAV' : 'MEERA', font: font('anton'), size: 25, base: 3, hole: 4 });
    put('dual', piece(d.parts, ['#ffffff', fil[1]], d.box, d.t), d.w * 0.95, d.t * 2);
  };
  const pic = new Image(), makeLitho = () => { if (!pic.width) return;
    const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0);
    const o = { shape: 'flat', crop: 'photo', size: 100, thin: 0.8, thick: 3, border: 2, zoom: 1, panX: 0, panY: 0, bright: 0, contrast: 10, frame: 'box', fwidth: 9, fdepth: 22 }, m = LT.assemble(LT.build(c, o, 0.5), o);
    put('litho', piece(m.parts, ['#fff', '#bbb', fil[1], fil[1]], m.box, m.t, m.glow), m.w, m.t); paint();
  }; pic.onload = () => makeLitho(); pic.src = LT.SAMPLE;
  const paint = () => { // each object turns with the scroll position
    if (!homeOn()) return;
    document.querySelectorAll('#products canvas').forEach(cv => {
      const id = cv.dataset.item, g = items[id], b = cv.getBoundingClientRect(); if (!g || b.bottom < -80 || b.top > innerHeight + 80) return;
      const p = still.matches ? 0 : ((b.top + b.height / 2) / innerHeight - 0.5) * 2; // -1 leaving the top, 1 entering the bottom
      for (const k in items) items[k].visible = k === id;
      g.rotation.set(0, 0, 0);
      const tilt = id === 'key' ? -0.55 - p * 0.35 : -Math.PI / 2 + (id === 'dual' ? 0.3 : 0.1), spin = id === 'dual' ? p * 1.0 : id === 'key' ? 0.22 - p * 0.4 : 0.35 + p * 0.5;
      g.rotation.order = 'XYZ'; g.rotation.x = tilt; g.children[0].parent.rotation.z = spin;
      const [w, h] = sizeOf[id], asp = cv.clientWidth / cv.clientHeight, half = Math.tan(11 * Math.PI / 180);
      const px = Math.min(2, devicePixelRatio), cw = Math.round(cv.clientWidth * px), ch = Math.round(cv.clientHeight * px);
      if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
      r2.setSize(cw, ch, false); c2.aspect = asp; c2.position.set(0, 0, Math.max(w / 2 / (half * asp * (id === 'litho' && asp > 1.3 ? 0.42 : 0.8)), h / 2 / (half * (id === 'litho' ? 0.66 : 0.6))) + 20); const wide = id === 'litho' && asp > 1.3; c2.setViewOffset(cw, ch, wide ? -cw * 0.16 : 0, wide ? 0 : -ch * 0.07, cw, ch); c2.lookAt(0, 0, 0); c2.updateProjectionMatrix();
      r2.render(s2, c2); const x = cv.getContext('2d'); x.clearRect(0, 0, cw, ch); x.drawImage(r2.domElement, 0, 0);
    });
  };
  let tick = 0; const later = () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; paint(); }); };
  addEventListener('scroll', later, { passive: true }); addEventListener('resize', later);
  hero.items = all => { makeItems(); if (all) makeLitho(); paint(); };
} catch (e) { $('heroView').textContent = good(name); $('heroView').classList.add('plain'); }

$('chips').innerHTML = Studio.FILAMENTS.map(([n, c], i) => `<button type="button" data-i="${i}" aria-label="${n}" title="${n}"><i style="--c:${c}"></i></button>`).join('');
const pickFil = i => {
  fil = Studio.FILAMENTS[i]; Studio.theme(fil[1]); for (const b of $('chips').children) b.setAttribute('aria-pressed', +b.dataset.i === i);
};
$('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; pickFil(+b.dataset.i); if (hero) { hero.paint(); hero.print(1100); hero.items(true); } strip(); });
pickFil(Math.max(0, Studio.FILAMENTS.findIndex(f => f[2] === load().c0)));
let wait = 0;
$('hname').addEventListener('input', e => {
  name = e.target.value; const ok = good(name);
  $('hmsg').textContent = ok || !name.trim() ? '' : 'Use English letters, numbers and simple signs.';
  clearTimeout(wait); if (!ok) return;
  wait = setTimeout(() => { if (hero) hero.print(1100); strip(); if (hero) hero.items(); }, 260);
});
$('hgo').addEventListener('submit', e => { e.preventDefault(); send({ design: 'outline' }); const a = $('strip').firstElementChild; location.href = a.getAttribute('href'); });
const open = () => { if (!homeOn()) return; pickFil(Math.max(0, Studio.FILAMENTS.findIndex(f => f[2] === load().c0))); if (hero) hero.paint(); if (hero) { hero.print(2400); hero.items(true); } strip(); };
addEventListener('bro:home', open); open();
}
