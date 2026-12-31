// De arcos a juego: parte la trayectoria en botes y golpes, la pasa a 3D y decide saque, golpes y ganador de cada punto.
if (typeof require !== 'undefined') { Object.assign(globalThis, require('./vision.js'), require('./geom.js')); }

function splitArcs(pts, fps, ppm) {            // corta donde la velocidad cambia de golpe (bote, pala o red)
  const n = pts.length, w = Math.max(5, Math.min(8, Math.round(fps * .07))), m = 3; if (n < 2 * m + 1) return [pts]; let b = null;
  const er = (p, k, q) => p.reduce((s, z) => s + (z[k] - fit(p, k, z.t, q)) ** 2, 0);
  for (let i = m; i <= n - m; i++) {
    const p = pts.slice(Math.max(0, i - w), i), q = pts.slice(i, i + w), t = (p[p.length - 1].t + q[0].t) / 2, Q = z => z.length > 4, h = .5, v = (z, k) => fit(z, k, t + h, Q(z)) - fit(z, k, t - h, Q(z));
    const J = Math.hypot(v(p, 'x') - v(q, 'x'), v(p, 'y') - v(q, 'y')) * fps / ppm; if (J < 1.3 || (b && J < b.J)) continue;
    const all = [...p, ...q], e1 = er(all, 'x', 1) + er(all, 'y', 1), e2 = er(p, 'x', Q(p)) + er(p, 'y', Q(p)) + er(q, 'x', Q(q)) + er(q, 'y', Q(q)); if (e2 < e1 * .45 && e1 / all.length > .12) b = { J, i };
  }
  return b ? [...splitArcs(pts.slice(0, b.i), fps, ppm), ...splitArcs(pts.slice(b.i), fps, ppm)] : [pts];
}
function slope(p, end) { const q = end ? p.slice(-6) : p.slice(0, 6), t = end ? q[q.length - 1].t : q[0].t, h = .5, f = k => (fit(q, k, t + h, q.length > 5) - fit(q, k, t - h, q.length > 5)); return [f('x'), f('y')]; }
function meet(a, b) {                          // instante y lugar en que se cruzan dos arcos seguidos
  const p = a.slice(-7), q = b.slice(0, 7), t0 = a[a.length - 1].t, t1 = b[0].t; let m = null;
  for (let t = t0 - 2; t <= t1 + 2; t += .1) { const x1 = fit(p, 'x', t, p.length > 5), y1 = fit(p, 'y', t, p.length > 5), x2 = fit(q, 'x', t, q.length > 5), y2 = fit(q, 'y', t, q.length > 5), d = Math.hypot(x1 - x2, y1 - y2) + .05 * Math.max(0, t0 - t, t - t1); if (!m || d < m.d) m = { d, t, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }; } return m;
}
function buildEvents(tracks, cam, fps, ppm) {
  const arcs = tracks.flatMap(tr => splitArcs(tr.pts, fps, ppm).map(a => { a.q = tr.score === undefined ? 1 : tr.score / tr.pts.length / (tr.pts.length < 4 ? .4 : 1); return a; })).filter(a => a.length >= 3).sort((a, b) => a[0].t - b[0].t), ev = [];
  const tab = (x, y, z = BR) => onPlane(cam.P, x, y, z) || [9, 9];
  // un mismo vuelo partido en dos por un parpadeo se vuelve a unir si una sola parábola 3D lo explica
  for (let i = 0; i + 1 < arcs.length;) { const a = arcs[i], b = arcs[i + 1], g = b[0].t - a[a.length - 1].t; if (g <= Math.max(3, fps * .1) && a.length + b.length >= 7) { const u = [...a, ...b.filter(p => p.t > a[a.length - 1].t)], f = fitFlight(cam, u, fps); if (f && f.rms < .013 * ppm && f.speed < 40) { const e = ends(u, f); if (e) { u.q = Math.max(a.q, b.q); arcs.splice(i, 2, u); continue; } } } i++; }
  function ends(u, f) { return [u[0], u[u.length - 1]].every(p => { const q = proj(cam.P, f.at(p.t)); return Math.hypot(q[0] - p.x, q[1] - p.y) < .025 * ppm + 2; }); }
  const tryBounce = (a, b) => {                 // ¿encaja un bote? baja, toca la mesa y sube sin cambiar de sentido
    const m = meet(a, b), [X, Y] = tab(m.x, m.y); if (!(X > -.08 && X < TL + .08 && Y > -.1 && Y < TW + .1)) return null; const an = [{ t: m.t, p: [X, Y, BR] }], f = fitFlight(cam, a.slice(-26), fps, an), g = fitFlight(cam, b.slice(0, 26), fps, an); if (!f || !g) return null;
    const u = f.at(m.t), v = g.at(m.t), r = Math.max(f.rms, g.rms), hu = Math.hypot(u[3], u[4]), hv = Math.hypot(v[3], v[4]), cos = (u[3] * v[3] + u[4] * v[4]) / (hu * hv + 1e-6);
    return u[5] < -.4 && v[5] > .4 && v[5] < -u[5] * 1.25 + .6 && (cos > .5 || hu < .8 || hv < .8) && r < .026 * ppm && hv < (Math.min(a.length, b.length) < 6 ? hu * 2.4 + 2 : hu * 1.6 + 1) ? { m, X, Y, vin: u.slice(3), vout: v.slice(3), r } : null; };
  for (let i = 0; i + 1 < arcs.length; i++) {
    let a = arcs[i], b = arcs[i + 1]; const gap = b[0].t - a[a.length - 1].t; if (gap > fps * .22 || a.length < 3 || b.length < 3) continue;
    const m = meet(a, b), lim = .2 * ppm + gap * 3; let done = false, best = m.d <= lim ? tryBounce(a, b) : null;
    if (!best) for (const k of [-1, 1, -2, 2]) { const c = k < 0 ? [a.slice(0, k), [...a.slice(k), ...b.filter(p => p.t > a[a.length - 1].t)]] : [[...a, ...b.slice(0, k).filter(p => p.t > a[a.length - 1].t)], b.slice(k)]; if (c[0].length < 3 || c[1].length < 3 || meet(c[0], c[1]).d > lim) continue; const z = tryBounce(c[0], c[1]); if (z && (!best || z.r < best.r)) { best = z; best.c = c; } }
    if (!best && i && !ev.some(e => e.b === i)) { const z = arcs[i - 1], g = a[0].t - z[z.length - 1].t; if (g <= 3 && z.length > 3) { const w = [...z, ...a.filter(p => p.t > z[z.length - 1].t)]; for (const k of [0, -1, -2, 1]) { const A = k < 0 ? w.slice(0, k) : k ? [...w, ...b.filter(p => p.t > a[a.length - 1].t).slice(0, k)] : w, t = A[A.length - 1].t, B = k < 0 ? [...w.slice(k), ...b.filter(p => p.t > w[w.length - 1].t)] : b.filter(p => p.t > t || !k); if (B.length < 3 || meet(A, B).d > lim) continue; const q = tryBounce(A, B); if (q && (!best || q.r < best.r)) { best = q; best.c = [A, B]; } } } }
    if (best) { if (best.c) { const qa = a.q, qb = b.q; [a, b] = best.c; a.q = qa; b.q = qb; arcs[i] = a; arcs[i + 1] = b; } ev.push({ type: 'bote', t: best.m.t, x: best.m.x, y: best.m.y, X: best.X, Y: best.Y, a: i, b: i + 1, vin: best.vin, vout: best.vout }); done = true; }
    else if (m.d > lim) continue;
    if (!done) { const [ax, ay] = slope(a, 1), [bx, by] = slope(b, 0), p = proj(cam.P, [0, TW / 2, .2]), q = proj(cam.P, [TL, TW / 2, .2]), L = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / L, dy = (q[1] - p[1]) / L, ua = (ax * dx + ay * dy) * fps / ppm, ub = (bx * dx + by * dy) * fps / ppm;
      if (ua * ub < 0 && Math.abs(ua - ub) > 2) ev.push({ type: 'golpe', t: m.t, x: m.x, y: m.y, side: ub > 0 ? 'I' : 'D', a: i, b: i + 1 }); }
  }
  return { arcs, ev };
}
function flights(arcs, ev, cam, fps) {         // cada arco en 3D, anclado en los botes que lo limitan
  return arcs.map((a, i) => { const anc = ev.filter(e => e.type === 'bote' && (e.a === i || e.b === i)).map(e => ({ t: e.t, p: [e.X, e.Y, BR] })); const f = fitFlight(cam, a, fps, anc); return f && { ...f, i, anc: anc.length, t0: a[0].t, t1: a[a.length - 1].t }; });
}
if (typeof module !== 'undefined') module.exports = { splitArcs, buildEvents, flights, meet, slope };

/* ---------- Del vuelo al punto ---------- */
function buildPoints(arcs, ev, cam, fps, ppm) {
  const mid = TL / 2, side = X => X < mid ? 'I' : 'D', opp = s => s === 'I' ? 'D' : 'I', T = t => t / fps, bo = ev.filter(e => e.type === 'bote');
  // sentido de cada arco a lo largo de la mesa
  const A0 = proj(cam.P, [0, TW / 2, .2]), A1 = proj(cam.P, [TL, TW / 2, .2]), L = Math.hypot(A1[0] - A0[0], A1[1] - A0[1]), dx = (A1[0] - A0[0]) / L, dy = (A1[1] - A0[1]) / L, U = p => ((p.x - A0[0]) * dx + (p.y - A0[1]) * dy) / L * TL;
  const segs = arcs.map((a, i) => { const p = a[0], q = a[a.length - 1], d = U(q) - U(p), s = (q.t - p.t) / fps; return { i, a, t0: p.t, t1: q.t, u0: U(p), u1: U(q), d, v: d / Math.max(s, 1 / fps) }; }).filter(s => Math.abs(s.v) > 1.1 && Math.abs(s.d) > .1);
  // golpes: arcos seguidos en el mismo sentido
  const shots = []; for (const s of segs) { const l = shots[shots.length - 1], dir = s.v > 0 ? 1 : -1; if (l && l.dir === dir && s.t0 - l.t1 < fps * .55 && (dir > 0 ? s.u0 > l.u1 - .5 : s.u0 < l.u1 + .5)) { l.segs.push(s); l.t1 = s.t1; l.u1 = s.u1; } else shots.push({ dir, segs: [s], t0: s.t0, t1: s.t1, u0: s.u0, u1: s.u1 }); }
  for (const s of shots) { s.by = s.dir > 0 ? 'I' : 'D'; const ids = new Set(s.segs.map(z => z.i)); s.b = bo.filter(e => ids.has(e.a) || ids.has(e.b)); s.trip = Math.abs(s.u1 - s.u0); s.own = s.b.filter(e => side(e.X) === s.by); s.far = s.b.filter(e => side(e.X) !== s.by); }
  const good = shots.filter(s => s.far.length || s.own.length || (s.trip > .9 && Math.max(...s.segs.map(z => (z.a.q ?? 1))) > .62) || (s.trip > .55 && Math.max(...s.segs.map(z => (z.a.q ?? 1))) > .8));
  // puntos: se abre con un saque (bote propio y bote contrario) y se cierra cuando la bola no vuelve
  const pts = []; let g = [];
  const close = () => { if (g.length && (isServe(g[0]) || g.length >= 2 || fromEnd(g[0]))) pts.push(g); g = []; };
  const fromEnd = s => s.far.length && s.trip > 1.5 && (s.dir > 0 ? s.u0 < .7 : s.u0 > TL - .7);
  const isServe = s => s.own.length && (s.far.length || s.u1 * s.dir > (mid - (s.dir < 0 ? TL : 0)) * s.dir);
  for (const s of good) { const l = g[g.length - 1];
    if (l && s.by === l.by && !(isServe(s) && s.far.length && l.far.length)) { const dt = (s.t0 - l.t1) / fps;
      if (dt < .35 && !(l.far.length && s.far.length)) { l.segs.push(...s.segs); l.b.push(...s.b); l.own.push(...s.own); l.far.push(...s.far); l.t1 = s.t1; l.u1 = s.u1; continue; }      // el mismo golpe, visto en dos trozos
      if (dt < 1.1 && l.far.length) g.push({ dir: -l.dir, by: opp(l.by), segs: [], b: [], own: [], far: [], t0: l.t1, t1: s.t0, u0: l.u1, u1: s.u0, dead: 1, hid: 1 }); }                       // la devolución no se vio, pero la hubo
    const l2 = g[g.length - 1]; if (l && (s.t0 - l.t1 > fps * 1.1 || (isServe(s) && s.far.length && s.t0 - l.t1 > fps * .7) || s.by === l2.by)) close(); g.push(s); }
  close();
  // bola que aparece muerta junto a la red tras un bote bueno: el que devolvía la ha tirado a la red
  const U2 = arcs.map(a => ({ t: a[0].t, a: U(a[0]), b: U(a[a.length - 1]), n: a.length, k: a }));
  for (const g of pts) { const l = g[g.length - 1], f = l.far[0]; if (!f) continue; const nx = U2.find(z => z.t > f.t + fps * .12 && z.t < f.t + fps * 1.1 && z.t > l.t1 - 1 && Math.abs(z.a - mid) < .28 && Math.abs(z.b - z.a) < .6 && !g.some(s => s.segs.some(q => q.a === z.k))); if (nx) g.push({ dir: -l.dir, by: opp(l.by), segs: [], b: [], own: [], far: [], t0: Math.max(f.t, l.t1), t1: nx.t, u0: l.u1, u1: mid, dead: 1 }); }
  const inP = new Set(pts.flat()), out = pts.map(g => finish(g, cam, fps, ppm, { side, opp, mid })).filter(Boolean);
  out.loose = good.filter(s => !inP.has(s) && s.far.length).map(s => describe(s, 0, [s], cam, fps, ppm, { side, opp, mid })); return out;
}
function finish(g, cam, fps, ppm, { side, opp, mid }) {
  const shots = g.map((s, i) => describe(s, i, g, cam, fps, ppm, { side, opp, mid })), z = shots[shots.length - 1], server = shots[0].by; let win, how, sure = true;
  if (z.land) { win = z.by; how = shots.length === 1 ? 'saque directo' : 'golpe ganador'; sure = !z.guess; }
  else { win = opp(z.by); const s = g[g.length - 1], uEnd = s.u1, reach = s.dir > 0 ? uEnd : TL - uEnd; how = reach < mid + .3 ? 'red' : 'fuera'; sure = reach < mid + .3 || reach > TL * .82; }
  if (shots.length === 1 && !g[0].own.length) sure = false;
  return { t0: g[0].t0 / fps, t1: g[g.length - 1].t1 / fps, server, n: shots.length, win, how, sure, shots };
}
const kmh = q => Math.hypot(q[3], q[4], q[5]) * 3.6, rp = (t, x, y, v) => { const o = [+t.toFixed(3), Math.round(x), Math.round(y)]; if (v > 0 && v < 160) o.push(+v.toFixed(1)); return o; };
function describe(s, i, g, cam, fps, ppm, { side, opp, mid }) {
  const b = s.far[0], first = s.segs[0], anc = s.b.map(e => ({ t: e.t, p: [e.X, e.Y, BR], e })), out = { by: s.by, t: s.t0 / fps, land: null, path: [] }; if (s.dead) { out.hid = true; return out; }
  // tramo que cruza la red: del golpe (o del bote propio, en el saque) al bote contrario
  const cross = s.segs.find(z => (z.u0 - mid) * (z.u1 - mid) <= 0) || s.segs.find(z => b && b.a === z.i) || first, fl = z => fitFlight(cam, z.a.filter((_, k) => k < 60), fps, anc.filter(q => q.e.a === z.i || q.e.b === z.i));
  const F = new Map(s.segs.map(z => [z, fl(z)])), f0 = F.get(first), fc = F.get(cross), ok = f => f && f.rms < .03 * ppm && f.speed < 45;
  if (b) out.land = [b.X, b.Y], out.tl = b.t / fps;
  else if (ok(fc)) { let t = cross.t1, q; for (let k = 0; k < fps * .6; k++, t++) { q = fc.at(t); if (q[2] < BR) break; } if (q[2] < BR && fc.rms < .02 * ppm && q[0] > .08 && q[0] < TL - .08 && q[1] > .05 && q[1] < TW - .05 && side(q[0]) !== s.by && (s.u1 - mid) * s.dir > .2 && t < cross.t1 + fps * .12) { out.land = [q[0], q[1]]; out.tl = t / fps; out.guess = true; } }
  if (ok(f0) && anc.some(q => q.e.a === first.i)) { const v = f0.v0; out.speed = Math.hypot(...v) * 3.6; const h = f0.at(first.t0); out.from = [h[0], h[1], h[2]]; }
  if (ok(fc) && anc.some(q => q.e.a === cross.i || q.e.b === cross.i)) { for (let t = cross.t0; t <= cross.t1; t += .25) { const q = fc.at(t); if ((q[0] - mid) * s.dir >= 0) { const h = (q[2] - .1525) * 100; if (h > -2 && h < 130) out.net = Math.max(0, h); break; } } }
  for (const z of s.segs) { const f = F.get(z), an = anc.some(q => q.e.a === z.i || q.e.b === z.i), v = ok(f) && (an || z.a.length > 11) ? t => kmh(f.at(t)) : () => undefined; for (let k = 0; k < z.a.length; k += Math.max(1, Math.round(fps / 30))) out.path.push(rp(z.a[k].t / fps, z.a[k].x, z.a[k].y, v(z.a[k].t)));
    for (const q of anc) { const t = q.t; if (q.e.b === z.i && t < z.a[0].t) out.path.push(rp(t / fps, q.e.x, q.e.y, v(t))); if (q.e.a === z.i && t > z.a[z.a.length - 1].t) out.path.push(rp(t / fps, q.e.x, q.e.y, v(t))); } }
  out.path.sort((a, b) => a[0] - b[0]);
  return out;
}
if (typeof module !== 'undefined') Object.assign(module.exports, { buildPoints });
function analyse(D, quad) {                    // D: candidatas por fotograma + mesa; todo lo demás sale de aquí
  const cam = camera(quad || D.quad, D.W, D.H); if (!cam) return { points: [], bad: 1 };
  if (D.flip !== undefined && 0) return null; const p = proj(cam.P, [0, TW / 2, 0]), q = proj(cam.P, [TL, TW / 2, 0]), a = proj(cam.P, [TL / 2, 0, 0]), b = proj(cam.P, [TL / 2, TW, 0]), ppm = Math.max(Math.hypot(p[0] - q[0], p[1] - q[1]) / TL, Math.hypot(a[0] - b[0], a[1] - b[1]) / TW), o = { ppm, fps: D.fps, minQ: .4 };
  // solo interesa lo que pasa cerca de la mesa: caja 3D de 1,6 m a cada lado y 1,6 m de alto
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const X of [-1.5, TL + 1.5]) for (const Y of [-.7, TW + .7]) for (const Z of [-.5, 1.3]) { const w = cam.P[2][0] * X + cam.P[2][1] * Y + cam.P[2][2] * Z + cam.P[2][3]; if (w < .3) continue; const [u, v] = proj(cam.P, [X, Y, Z]); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [X, Y] of WORLD) for (const Z of [0, .5]) { const [u, v] = proj(cam.P, [X, Y, Z]); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  // la bola vive encima de la mesa y un poco más allá de los extremos: ahí pesa todo; fuera, poco
  const hull = P => { const s = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), h = z => { const o = []; for (const q of z) { while (o.length > 1 && cross(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q); } o.pop(); return o; }; return [...h(s), ...h(s.reverse())]; }, prism = (ex, ey, z0, z1) => { const P = []; for (const X of [-ex, TL + ex]) for (const Y of [-ey, TW + ey]) for (const Z of [z0, z1]) { const w = cam.P[2][0] * X + cam.P[2][1] * Y + cam.P[2][2] * Z + cam.P[2][3]; if (w > .35) P.push(proj(cam.P, [X, Y, Z])); } return P.length > 3 ? hull(P) : null; }, in1 = prism(.15, .1, 0, .75), inH = (h, x, y) => { if (!h) return true; for (let i = 0; i < h.length; i++) if (cross(h[i], h[(i + 1) % h.length], [x, y]) < 0) return false; return true; };
  const alta = prism(1.2, .5, 0, 3.4), near = (x, y, f) => inH(in1, x, y) ? 1 : x > u0 && x < u1 && y > v0 && y < v1 ? .7 : x > x0 && x < x1 && y > y0 && y < y1 ? .35 : f && inH(alta, x, y) ? .35 : 0;
  // ¿se comporta como una bola? tamaño esperado, estela en el sentido del vuelo y vuelo con gravedad dentro del área de juego
  const F = cam.f * D.W, dep = (() => { const z = [TL / 2, TW / 2, .15]; return cam.P[2][0] * z[0] + cam.P[2][1] * z[1] + cam.P[2][2] * z[2] + cam.P[2][3]; })(), size = (x, y) => { const g = onPlane(cam.P, x, y, .15); let d = dep; if (g && g[0] > -2 && g[0] < TL + 2 && g[1] > -2 && g[1] < TW + 2) d = cam.P[2][0] * g[0] + cam.P[2][1] * g[1] + cam.P[2][2] * .15 + cam.P[2][3]; return .04 * F / Math.max(.4, d); };
  // fino: cuenta también las estelas tenues y medio transparentes de una bola rápida (partidos con pocas imágenes por segundo)
  const cand = fino => { const big = [], C = D.C.map(c => { const l = [], G2 = []; big.push(G2); for (const y of fino ? c : c.slice(0, 40)) { const z = { x: y.x, y: y.y, n: y.n, w: y.w, long: y.long, wide: y.wide, ang: y.ang, c: fino ? y.c : y.c0 ?? y.c, s: 0 }; const nr = near(z.x, z.y, fino); if (!nr) continue; const r = z.wide / size(z.x, z.y); if (r > 2.1 && r < 2.7 && nr === 1 && (z.c ?? 1) > .7) G2.push({ ...z, s: .4 }); if (r < .3 || r > 2.1) continue; const sz = r < .55 ? .6 : r > 1.6 ? .5 : 1; z.s = nr * (z.c ?? 1) * sz * Math.min(1, z.w * (fino ? Math.max(1, Math.min(3, z.long / (1.6 * z.wide))) : 1) / 45); l.push(z); }
    // una estela que pasa por delante de algo claro (el árbitro, un cartel) sale partida en dos: se añade también entera
    if (fino) for (let i = l.length; i--;) for (let j = i; j--;) { const p = l[i], q = l[j]; if (p.long < 2.2 * p.wide || q.long < 2.2 * q.wide) continue; const dx = q.x - p.x, dy = q.y - p.y, D2 = Math.hypot(dx, dy); if (D2 > (p.long + q.long) * .5 + 14 || D2 < (p.long + q.long) * .35) continue; const an = Math.atan2(dy, dx), g = z => { let k = Math.abs(an - z.ang) % Math.PI; return k > Math.PI / 2 ? Math.PI - k : k; }; if (g(p) > .2 || g(q) > .2) continue; const ux = dx / D2, uy = dy / D2, a = -p.long / 2, b = D2 + q.long / 2, c = (a + b) / 2; l.push({ ...p, x: p.x + ux * c, y: p.y + uy * c, n: p.n + q.n, long: b - a, wide: Math.max(p.wide, q.wide), ang: an, c: Math.max(p.c, q.c), s: Math.max(p.s, q.s) * 1.05 }); if (l.length > 140) break; }
    l.sort((a, b) => b.s - a.s); return l.slice(0, fino ? 40 : 16).filter(z => z.s > .05); }); C.big = big; return C; }, C = cand(false);

  o.phys = tr => {
    let sz = 0, al = 0, na = 0; tr.pts.forEach((z, i) => { const e = size(z.x, z.y), r = z.wide / e; sz += r > .35 && r < 1.9 ? 1 : 0; const w = tr.pts[i + 1] || tr.pts[i - 1], vx = w.x - z.x, vy = w.y - z.y; if (z.ang !== undefined && z.long > 1.7 * z.wide && z.long > 4) { na++; let k = Math.abs(Math.atan2(vy, vx) - z.ang) % Math.PI; if (k > Math.PI / 2) k = Math.PI - k; al += k < .5 ? 1 : 0; } });
    const col = tr.pts.reduce((s, z) => s + (z.c ?? 1), 0) / tr.pts.length; let m = col * (.25 + .75 * sz / tr.pts.length) * (na > 2 ? .3 + .7 * al / na : 1); if (tr.pts.length < 6) return m;
    const parts = splitArcs(tr.pts, D.fps, ppm).filter(a => a.length >= 6); if (!parts.length) return m; let good = 0, all = 0;
    for (const a of parts) { all += a.length; const f = fitFlight(cam, a, D.fps); if (!f || f.rms > .03 * ppm) continue; const u = f.at(a[0].t), v = f.at(a[a.length - 1].t), io = p => p[0] > -2.6 && p[0] < TL + 2.6 && p[1] > -1.6 && p[1] < TW + 1.6 && p[2] > -.9 && p[2] < 2.4; if (io(u) && io(v) && f.speed < 45) good += a.length; }
    return m * (.35 + .65 * good / all);
  };
  const tracks = pickTracks(linkTracks(C, o), near, o), { arcs, ev } = buildEvents(tracks, cam, D.fps, ppm), points = buildPoints(arcs, ev, cam, D.fps, ppm); // ¿hay alguien en los dos extremos? se mira cuánto se mueve la imagen detrás de cada lado
  const zone = (a, b) => { const P = []; for (const X of [a, b]) for (const Y of [-.5, TW + .5]) for (const Z of [-.65, .75]) { const w = cam.P[2][0] * X + cam.P[2][1] * Y + cam.P[2][2] * Z + cam.P[2][3]; if (w > .35) P.push(proj(cam.P, [X, Y, Z])); } return P.length > 3 ? hull(P) : null; }, zI = zone(-1.5, -.12), zD = zone(TL + .12, TL + 1.5), tb = zone(0, TL); let nI = 0, nD = 0, solo = null;
  if (zI && zD) { const hI = [], hD = []; for (const c of D.C) { let a = 0, b = 0; for (const z of c.slice(0, 40)) { const i = inH(zI, z.x, z.y), d = inH(zD, z.x, z.y); if (i && !d) a++; else if (d && !i) b++; } nI += a; nD += b; hI.push(a); hD.push(b); } const n = D.C.length, md = l => l.sort((a, b) => a - b)[n >> 1], mI = md(hI), mD = md(hD); if (nI > 6 * nD && nI / n > 1.5) solo = 'I'; else if (nD > 6 * nI && nD / n > 1.5) solo = 'D';
    else if (mI > 5 && mI > 4.5 * (mD + .5)) solo = 'I'; else if (mD > 5 && mD > 4.5 * (mI + .5)) solo = 'D'; }      // la mediana no se deja engañar por temblores ni reflejos
  const parece = solo; if (D.modo === 'partido') solo = null;      // el modo lo elige el entrenador
  const out = { solo, parece, act: [nI / D.C.length, nD / D.C.length], points, loose: points.loose, arcs, ev, cam, ppm, tracks };
  // con pocas imágenes por segundo la salida del bote apenas se ve: si faltan casi todos los botes, se busca golpe a golpe
  if (!solo && D.fps < 40) { const l = points.flatMap(p => p.shots), seen = l.filter(s => s.land && !s.guess).length; if (seen < l.length * .5 || !l.length) { const Cf = cand(true), q = strokePoints(out, D, Cf, linkTracks(Cf, o)), n = q.flatMap(p => p.shots).filter(s => s.land && !s.guess).length; if (n >= seen) { out.points = q; out.loose = []; out.low = true; } } }
  // si juega solo y la bola vuelve, hay un panel (u otra pared) devolviéndola
  if (solo && points.some(p => p.shots.length >= 4)) panelCycle(out, D, solo);
  if (solo) { const cnt = l => l.flatMap(p => p.shots).filter(s => s.land && !s.guess).length, k = Math.max(1, Math.round(D.fps / 30)), th = l => k > 1 ? l.filter((_, i) => i % k === 0) : l, D2 = k > 1 ? { ...D, fps: D.fps / k, C: th(D.C), ts: D.ts && th(D.ts) } : D, C2 = th(C); C2.big = th(C.big);
    const q = strokePoints({ ...out, points: [] }, D2, C2, linkTracks(C2, { ...o, fps: D2.fps }), solo), a = cnt(out.points), b = cnt(q); if (b > a) { out.points = q; out.loose = []; const l = q.flatMap(p => p.shots).filter(s => s.by === solo); out.panel = q.some(p => p.shots.length >= 4) ? { ok: l.filter(s => s.land && !s.guess).length, tot: l.length } : undefined; } }
  return out;
}
if (typeof module !== 'undefined') Object.assign(module.exports, { analyse });

/* ---------- Panel de rebote: pala -> bote lejano -> panel -> bote cercano ---------- */
const flyT = (s, dt, m) => flyS(s, dt, m / 14);      // con efecto: m > 0 hace caer la bola antes
function panelCycle(r, D, me) {
  const { cam, arcs, points, ppm } = r, fps = D.fps, opp = me === 'I' ? 'D' : 'I', far = me === 'I' ? 1 : -1, P = new Map(), P2 = new Map(); for (const a of arcs) for (const p of a) { if ((a.q ?? 1) > .45) P.set(Math.round(p.t), p); if ((a.q ?? 1) > .2) P2.set(Math.round(p.t), p); }
  const A0 = proj(cam.P, [0, TW / 2, .2]), A1 = proj(cam.P, [TL, TW / 2, .2]), L = Math.hypot(A1[0] - A0[0], A1[1] - A0[1]), U = p => ((p.x - A0[0]) * (A1[0] - A0[0]) + (p.y - A0[1]) * (A1[1] - A0[1])) / L / L * TL * far + (far < 0 ? TL : 0);      // avance hacia el panel, 0..2,74
  const F = t => Math.round(t * fps), fr = (a, b) => { const o = []; for (let t = a; t <= b; t++) if (P.has(t)) o.push(P.get(t)); return o; };
  let ok = 0, tot = 0;
  const solveShot = (a, b, hit) => {           // a..b: fotogramas entre su golpe y la vuelta
    const all = fr(a, b), tail = []; if (all.length < 4) return null; const top = all.reduce((m, p) => U(p) > U(m) && U(p) < TL + 1.2 ? p : m, all[0]);
    let skip = 0; for (let i = all.findIndex(p => p === top); i >= 0; i--) { const p = all[i], n = tail[0]; if (n && (U(p) > U(n) + .03 || n.t - p.t > fps * .24)) { if (n.t - p.t > fps * .24 || ++skip > 2) break; continue; } if (U(p) < .75) break; tail.unshift(p); }      // solo la ida: siempre avanza hacia el panel
    // huecos: se buscan manchas de bola donde debería estar
    for (let k = 0; k < 9 && tail.length > 2; k++) { const i = tail.findIndex((p, j) => j && p.t - tail[j - 1].t > 1); const add = (t, x, y, R, at) => { const c = (D.C[t] || []).map(q => [Math.hypot(q.x - x, q.y - y), q]).filter(q => q[0] < R && (q[1].c ?? 1) > .5).sort((a, b) => a[0] - b[0])[0]; if (c) tail.splice(at, 0, { t, ...c[1] }); return !!c; };
      if (i > 0) { const p = tail[i - 1], q = tail[i], t = p.t + 1, f = 1 / (q.t - p.t); if (add(t, p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, .13 * ppm, i)) continue; }
      const p = tail[0], q = tail[1], t = p.t - 1; if (U(p) > 1 && t > a && add(t, 2 * p.x - q.x - (q.x - p.x) * .25, 2 * p.y - q.y, .16 * ppm, 0)) continue; break; }
    const z = tail; if (z.length < 4) return null; let best = null;
    for (let i = 1; i < z.length - 1; i++) for (const cut of [6, 4, 3]) {     // el bote está donde deja de bajar y salta hacia arriba
      const p = z[i], q = z[i + 1], g = q.t - p.t; if (g > 4 || p.y - q.y < .02 * ppm * Math.sqrt(g)) continue; if (z[i].y < z[Math.max(0, i - 1)].y - 2) continue; if (cut < 6 && i < cut - 1) continue; const pre = z.slice(Math.max(0, i - cut + (cut < 6 ? 1 : 0)), i + 1), post = z.slice(i + 1, i + 4).filter(s => s.t <= top.t); if (pre.length + post.length < 4 || pre.length < 2 || !post.length || (pre.length < 3 && !hit)) continue;
      for (const f of [.25, .5, .75]) { const tb = p.t + g * f, k = pre.slice(-4), x = fit(k, 'x', tb, k.length > 3), y = Math.min(p.y + .06 * ppm, Math.max(fit(k, 'y', tb, k.length > 3), p.y)), g0 = onPlane(cam.P, x, y, BR); if (!g0 || g0[0] < -.3 || g0[0] > TL + .3 || g0[1] < -.4 || g0[1] > TW + .4) continue;
        const v0 = hit ? [(g0[0] - hit[0]) / ((tb - hit[3]) / fps), (g0[1] - hit[1]) / ((tb - hit[3]) / fps), -2.4] : [9 * far, (z[z.length - 1].t - z[0].t > 2 ? (onPlane(cam.P, p.x, p.y, .05)?.[1] > TW / 2 ? 3 : -3) : 0), -2.4], res = s => { const [X, Y, t, vx, vy, vz, kx, e, mg] = s, o = []; for (const c of pre) { const q = flyT([X, Y, BR, vx, vy, vz], (c.t - t) / fps, mg), [u, v] = proj(cam.P, q); o.push((u - c.x) / 1.5, (v - c.y) / 1.5); } for (const c of post) { const q = fly([X, Y, BR, vx * kx, vy * kx, -vz * e], Math.max(0, (c.t - t) / fps)), [u, v] = proj(cam.P, q); o.push((u - c.x) / 2.5, (v - c.y) / 2.5); } if (hit) { const h = flyT([X, Y, BR, vx, vy, vz], (hit[3] - t) / fps, mg); o.push((h[0] - hit[0]) / .3, (h[1] - hit[1]) / .3, (h[2] - hit[2]) / .3); } o.push((kx - .8) / .2, (e - .87) / .08, mg / 5, Math.max(0, X * far - (far > 0 ? TL : 0)) / .06, Math.max(0, Y - TW) / .06, Math.max(0, -Y) / .06, Math.max(0, p.t - t) * 9, Math.max(0, t - q.t) * 9, (Math.abs(vz) < .5 ? 3 : 0)); return o; };
        const m = lm(res, [g0[0], g0[1], tb, ...v0, .8, .87, 1], 35), s = m.p, sc = m.e / (pre.length * 2 + post.length * 2 + (hit ? 3 : 0)) + (cut < 6 ? 1.2 : 0); if (s[5] > -.4 || s[3] * far < 1 || Math.hypot(s[3], s[4], s[5]) > 32) continue; if (!best || sc < best.sc) best = { sc, s, i, pre, post }; } }
    
    if (!best || best.sc > 9) return null; const s = best.s, X = s[0], Y = s[1]; if (X < -.06 || X > TL + .06 || Y < -.08 || Y > TW + .08 || (X - TL / 2) * far < 0) return null; const at = t => t > s[2] ? fly([X, Y, BR, s[3] * s[6], s[4] * s[6], -s[5] * s[7]], (t - s[2]) / fps) : flyT([X, Y, BR, s[3], s[4], s[5]], (t - s[2]) / fps, s[8]); return { land: [X, Y], tb: s[2], at, sc: best.sc, hit, mag: s[8], z };
  };
  for (const g of points) {
    const S = g.shots, f0 = t => F(t);
    // último golpe tras el bote que recibe: la bola aparece en el lado del panel
    const z = S[S.length - 1]; if (z.by === opp && z.land) { const a = f0(z.tl) + Math.round(fps * .15), w = []; for (let t = a; t < a + fps * .8; t++) if (P2.has(t) && U(P2.get(t)) > 1.5 && U(P2.get(t)) < TL + .6) w.push(P2.get(t)); if (w.length >= 3) { S.push({ by: me, t: Math.max(z.tl + .2, w[0].t / fps - .15), land: null, path: w.map(p => [+(p.t / fps).toFixed(3), Math.round(p.x), Math.round(p.y)]) }); g.t1 = w[w.length - 1].t / fps; } }
    S.forEach((s, k) => {
      if (s.by !== me) return; const pr = S[k - 1], nx = S[k + 1]; tot++;
      const a = pr && pr.land && !pr.guess ? f0(pr.tl) + 3 : f0(s.t) - 1, b = nx ? f0(nx.land ? nx.tl : nx.t + .35) - 2 : f0(s.t) + Math.round(fps * .75);
      // dónde y cuándo golpea: la bola que recibe, prolongada hasta que cambia de sentido
      let hit = null; if (pr && pr.land && !pr.guess) { const w = fr(f0(pr.tl) + 1, f0(pr.tl) + Math.round(fps * .5)), run = []; for (const p of w) { if (run.length && U(p) > U(run[run.length - 1]) + .02) break; run.push(p); } if (run.length >= 3) { const h = fitFlight(cam, run, fps, [{ t: pr.tl * fps, p: [pr.land[0], pr.land[1], BR] }]); const nxt = w.find(p => p.t > run[run.length - 1].t && U(p) > .3); if (h && h.rms < .03 * ppm) { const th = run[run.length - 1].t + Math.min(1.5, nxt ? Math.max(.5, (nxt.t - run[run.length - 1].t) / 2) : 1), q = h.at(th); if (q[2] > -.4 && q[2] < 1.2 && Math.abs(q[0]) < 4) hit = [q[0], q[1], q[2], th]; } } }
      const m = solveShot(a, b, hit) || (hit ? solveShot(a, b, null) : null); if (!m) return; ok++;
      s.land = m.land.map(v => v); s.tl = m.tb / fps; delete s.guess; delete s.hid; s.via = 1; if (m.sc < 2.5 && m.z.length > 7) s.mag = +m.mag.toFixed(1); { const w = new Map((s.path || []).map(q => [Math.round(q[0] * fps), q])); for (const p of m.z) if (p.t <= m.z[m.z.length - 1].t) w.set(p.t, rp(p.t / fps, p.x, p.y, kmh(m.at(p.t)))); const [bx, by] = proj(cam.P, [...m.land, BR]); w.set(m.tb, rp(m.tb / fps, bx, by, kmh(m.at(m.tb)))); w.set(m.tb + 1e-4, rp(m.tb / fps, bx, by, kmh(m.at(m.tb + 1e-3)))); s.path = [...w.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]); }
      const st = m.hit ? m.hit[3] : Math.max(a, m.tb - .35 * fps), q = m.at(st); s.t = st / fps; if (m.hit) { s.speed = Math.hypot(q[3], q[4], q[5]) * 3.6; s.from = [q[0], q[1], q[2]]; } else delete s.speed;
      delete s.net; for (let t = st; t < m.tb; t += .2) { const v = m.at(t); if ((v[0] - TL / 2) * far >= 0) { const h = (v[2] - .1525) * 100; if (h > -4 && h < 90) s.net = Math.max(0, h); break; } }
    });
    g.n = S.length;
  }
  // si entre un bote y el golpe siguiente pasa casi un segundo, ha empezado otro peloteo
  for (let i = 0; i < points.length; i++) { const g = points[i], S = g.shots; while (S.length > 2 && !S[S.length - 1].land && S[S.length - 2].hid) S.length -= 2; while (S.length > 1 && S[S.length - 1].hid) S.pop();
    const end = s => s.tl ?? (s.path.length ? s.path[s.path.length - 1][0] : s.t), k = S.findIndex((s, j) => j && s.t - end(S[j - 1]) > .9), z = k > 0 && S.slice(k); if (z) { S.length = k; if (z.length > 1) points.splice(i + 1, 0, { ...g, t0: z[0].t, server: z[0].by, n: z.length, shots: z }); g.t1 = Math.max(g.t0 + .1, end(S[k - 1])); } g.n = S.length; }
  for (let i = points.length; i--;) if (!points[i].shots.some(s => s.land)) points.splice(i, 1);      // sin un solo bote no hay peloteo
  r.panel = { ok, tot }; return r;
}

/* ---------- Pocas imágenes por segundo: se busca el golpe entero (vuelo, bote y salida) que mejor explica lo visto ---------- */
function wholeStrokes(r, D, C, all, solo) {
  const { cam, ppm } = r, fps = D.fps, mid = TL / 2, A0 = proj(cam.P, [0, TW / 2, .2]), A1 = proj(cam.P, [TL, TW / 2, .2]), L2 = (A1[0] - A0[0]) ** 2 + (A1[1] - A0[1]) ** 2, U = p => ((p.x - A0[0]) * (A1[0] - A0[0]) + (p.y - A0[1]) * (A1[1] - A0[1])) / L2 * TL, px = Math.max(1.2, .008 * ppm);
  const at = (s, t) => t <= s[2] ? flyT([s[0], s[1], BR, s[3], s[4], s[5]], (t - s[2]) / fps, s[8]) : fly([s[0], s[1], BR, s[3] * s[6], s[4] * s[6], -s[5] * s[7]], (t - s[2]) / fps);
  // con la mesa casi de canto, un píxel son muchos centímetros de ancho: el margen fuera de la mesa crece en proporción
  const qa = [[TL / 2, 0], [TL / 2, TW]].map(([x, y]) => proj(cam.P, [x, y, 0])), aX = Math.sqrt(L2), aY = Math.abs((qa[1][0] - qa[0][0]) * (A1[1] - A0[1]) - (qa[1][1] - qa[0][1]) * (A1[0] - A0[0])) / aX, tX = Math.max(.04, 1.2 * TL / aX), tY = Math.max(.04, 1.2 * TW / Math.max(4, aY)), alt = solo ? .7 : 3.2;
  const ef = s => solo ? 0 : Math.min(6, .7 * Math.max(0, Math.abs(s[3]) - 7));      // cuanto más fuerte pega, más efecto liftado lleva: cae antes
  let tip = null; const res = (P, free, mg = 2, ms = 4) => s => { const o = [], ida = solo && (s[3] > 0) === (solo === 'I'); if (ida) { mg = 4; ms = 6; } if (tip && tip[s[3] > 0 ? 1 : -1]) { const z = tip[s[3] > 0 ? 1 : -1]; o.push((Math.hypot(s[3], s[4], s[5]) - z) / (solo ? .22 : .4) / z); } for (const c of P) { const [u, v] = proj(cam.P, at(s, c.t)), d = Math.hypot(u - c.x, v - c.y) / px, w = d > 2.5 ? Math.sqrt(2.5 / d) : 1; o.push((u - c.x) / px * w, (v - c.y) / px * w); } const dir = s[3] > 0 ? 1 : -1, zn = (() => { const t = s[2] + (mid - s[0]) / (s[3] * .97) * fps; return at(s, Math.min(s[2], t))[2]; })(); o.push((s[6] - (ida ? .92 : solo ? .8 : .8 + ef(s) * .025)) / (ida ? .2 : solo ? .15 : .15 + ef(s) * .02), (s[7] - .87) / .07, (s[8] - mg - ef(s)) / (ms + ef(s)), free ? 0 : Math.max(0, -s[0], s[0] - TL) / tX, free ? 0 : Math.max(0, -s[1], s[1] - TW) / tY, Math.max(0, .17 - zn) / .03, Math.max(0, zn - alt) / .2, Math.max(0, dir * (mid - s[0]) + .1) / .05, Math.max(0, Math.hypot(s[3], s[4]) - 20) / 2, Math.max(0, Math.abs(s[4]) - .6 * Math.abs(s[3])) / .8); return o; };
  const grab = (s, t, R) => { if (t < 0 || t >= C.length) return null; const q = at(s, t), [u, v] = proj(cam.P, q); let b = null, bd = R; for (const c of C[t]) { const dx = c.x - u, dy = c.y - v; if (dx >= bd || dx <= -bd || dy >= bd || dy <= -bd) continue; const d = Math.sqrt(dx * dx + dy * dy); if (d < bd && (c.c ?? 1) > .45) { bd = d; b = c; } } return b && { t, ...b, d: bd }; };
  const low = s => !!solo && at(s, Math.min(s[2], s[2] + (mid - s[0]) / (s[3] * .97) * fps))[2] < .155;      // una bola buena pasa por encima de la red
  const redo = (P, m) => { let b = m; if (P.length < 4) return b; for (const d of [-1.4, -.7, .7, 1.4]) { const tb = m.p[2] + d, i = Math.max(0, Math.min(P.length - 2, P.findIndex(q => q.t > tb) - 1)), p = P[i], q = P[i + 1], f = (tb - p.t) / (q.t - p.t); if (Math.abs(f - .5) > 2) continue; const g = onPlane(cam.P, p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, BR); if (!g || g[0] < -.4 || g[0] > TL + .4 || g[1] < -.5 || g[1] > TW + .5) continue; const z = m.p.slice(); z[0] = g[0]; z[1] = g[1]; z[2] = tb; const n = lm(res(P), z, 25); if (n.e < b.e * .97) b = n; } return b; };
  const raro = (P, s, rms) => { const e = Math.max((Math.max(-s[0], s[0] - TL)) * .04 / tX, Math.max(-s[1], s[1] - TW) * .04 / tY); return e > .04 || rms > .014 * ppm + .3 || (e > .03 && rms > .01 * ppm) || (e > (tY > .05 ? .025 : 0) && Math.hypot(s[3], s[4], s[5]) > 12); };      // en un partido hay brazos y palas por medio: se pide un vuelo más limpio
  const H = [], taken = new Map(), key = p => p.t * 4096 + Math.round(p.x);
  const arcs = all.flatMap(tr => splitArcs(tr.pts, fps, ppm)).filter(a => a.length >= 4).map(a => ({ a, m: a.reduce((s, p) => s + (p.s ?? 1), 0) })).filter(z => z.m / z.a.length > .3).sort((x, y) => y.m - x.m).filter(({ a }) => { const old = a.filter(p => taken.has(key(p))).length; if (old > a.length * .7) return false; a.forEach(p => taken.set(key(p), 1)); return true; }).slice(0, Math.max(60, Math.round(D.C.length / fps * 16)));      // sin repetir los que son trozos de otro
  let hechos = 0; for (const { a } of arcs) { if (++hechos % 40 === 0) globalThis.avisa?.(hechos / arcs.length);
    const n = a.length, t0 = a[0].t, t1 = a[n - 1].t, dU = U(a[n - 1]) - U(a[0]), tries = []; let win = null;
    for (const dir of Math.abs(dU) < .25 ? [1, -1] : [Math.sign(dU)]) for (let tb = t0 - 1.5; tb <= t1 + 4; tb += 1) {
      const near = a.slice().sort((p, q) => Math.abs(p.t - tb) - Math.abs(q.t - tb)).slice(0, 4).sort((p, q) => p.t - q.t), g0 = onPlane(cam.P, fit(near, 'x', tb, 0), fit(near, 'y', tb, 0), BR); if (!g0 || g0[0] < -.5 || g0[0] > TL + .5 || g0[1] < -.6 || g0[1] > TW + .6 || (g0[0] - mid) * dir < -.35) continue;
      for (const vz of solo || n < 6 ? [-2.4] : [-2.4, -6]) { const cer = solo || n < 10 ? a : a.slice().sort((p, q) => Math.abs(p.t - tb) - Math.abs(q.t - tb)).slice(0, 8), m0 = lm(res(cer), [Math.max(.05, Math.min(TL - .05, g0[0])), Math.max(.05, Math.min(TW - .05, g0[1])), tb, solo ? 7 * dir : dir * Math.max(3, Math.min(18, Math.abs(dU) / Math.max(1, t1 - t0) * fps * 1.1)), 0, vz, .8, .87, 2], solo ? 9 : 12); if (m0.e / cer.length < 40) tries.push(m0); } }
    tries.sort((x, y) => x.e - y.e); for (const best of tries.slice(0, 5)) { let s = best.p, P = a, ok = true;
    for (let k = 0; k < 3; k++) { const Q = []; for (let t = Math.floor(Math.min(t0, s[2]) - fps * .3); t <= Math.max(t1, s[2]) + fps * .35; t++) { const q = grab(s, t, (k < 1 ? .09 : .055) * ppm + 1); if (q) Q.push(q); } if (Q.length < 5) { ok = false; break; } const m = lm(res(Q), s, 22); s = m.p; P = Q; P.e = m.e; }
    if (!ok) continue;
    // extremos: del golpe al siguiente; se corta donde deja de verse durante 4 fotogramas
    P = P.filter(q => { const [u, v] = proj(cam.P, at(s, q.t)); return Math.hypot(u - q.x, v - q.y) < .035 * ppm + 1; }); let i0 = P.findIndex(q => q.t >= s[2] - 1); if (i0 < 0) i0 = P.length - 1; let lo = Math.max(0, i0), hi = lo; while (lo > 0 && P[lo].t - P[lo - 1].t <= 4) lo--; while (hi < P.length - 1 && P[hi + 1].t - P[hi].t <= 3) hi++; P = P.slice(lo, hi + 1); const pre = P.filter(q => q.t <= s[2]), post = P.filter(q => q.t > s[2]);
    const m = redo(P, lm(res(P), s, 25)); s = m.p; const span = P.length ? P[P.length - 1].t - P[0].t + 1 : 1, rms = Math.sqrt(P.reduce((z, q) => { const [u, v] = proj(cam.P, at(s, q.t)); return z + (u - q.x) ** 2 + (v - q.y) ** 2; }, 0) / Math.max(1, P.length)), move = P.length ? Math.hypot(P[0].x - P[P.length - 1].x, P[0].y - P[P.length - 1].y) / ppm : 0, sp = Math.hypot(s[3], s[4], s[5]), go = P.length ? (([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]))([P[0], P[P.length - 1]].map(q => at(s, q.t))) : 0;
    const reg = res([])(s).reduce((z, v) => z + v * v, 0); if (P.length < 6 || pre.length < 3 || P.length / span < .6 || rms > .016 * ppm + .6 || reg > 9 || Math.hypot(s[3], s[4]) < (!solo && P.length > 9 ? 1.6 : 2.7) || Math.abs(s[3]) < (!solo && P.length > 9 ? 1.4 : 2.2) || sp > 24 || move < .3 || go < .9 || s[5] > -.5 || low(s) || (!solo && raro(P, s, rms))) continue;
    const q = P.reduce((z, c) => z + Math.min(1, c.s ?? 1), 0) - rms / px - reg * .3 + Math.min(2, post.length) * .8 - (span - P.length) * .5; if (q > 2.5 && (!win || q > win.q)) win = ({ s, P, q, dir: s[3] > 0 ? 1 : -1, a: P[0].t, b: P[P.length - 1].t, tb: s[2], rms, post: post.length, pre: pre.length }); }
    if (win) H.push(win);
  }
  // la mejor cadena de golpes: no se pisan y se alternan
  H.sort((x, y) => x.tb - y.tb); const B = [], K = []; H.forEach((h, i) => { B[i] = h.q; K[i] = -1; for (let j = 0; j < i; j++) { const g = H[j], dt = (h.tb - g.tb) / fps; if (dt < .22 || Math.min(g.b, g.tb + 30) - h.a > 2) continue; const v = B[j] + h.q + (dt < (solo ? 1.5 : 2.3) ? (g.dir !== h.dir ? 1.5 : solo && dt > .5 ? -1 : !solo && dt > 1.1 && h.s[5] < -4 ? 0 : -4) : 0); if (v > B[i]) { B[i] = v; K[i] = j; } } });
  let i = B.indexOf(Math.max(...B)); const S = []; while (i >= 0 && H[i]) { S.unshift(H[i]); i = K[i]; }
  fillGaps(S);
  /* Golpes rápidos: se ven en 4 o 5 fotogramas. Se buscan solo donde tiene que haber uno: entre dos bolas seguidas que van en el mismo sentido */
  function fillGaps(S) {
    const V = s => { const [u, v] = proj(cam.P, s); return { x: u, y: v }; }, ok = (c, dir) => (c.c ?? 1) > .45 && U(c) > -.4 && U(c) < TL + .5;
    const EXT = 2.6, find = (a, b, dir, minQ = 1.8) => { let win = null; a = Math.max(0, Math.ceil(a)); b = Math.min(C.length - 1, Math.floor(b)); const F = []; for (let t = a; t <= b; t++) F[t] = [...C[t], ...C.big[t]].filter(c => ok(c, dir));
      const seeds = []; for (let t = a; t + 2 <= b; t++) for (const p of F[t]) for (const q of F[t + 1]) { const d1 = (U(q) - U(p)) * dir, k = Math.hypot(q.x - p.x, q.y - p.y) / ppm; if (d1 < .06 || k < .08 || k > 1.1) continue; for (const w of F[t + 2]) { const d2 = (U(w) - U(q)) * dir, k2 = Math.hypot(w.x - q.x, w.y - q.y) / ppm; if (d2 < .06 || k2 > k * 2.6 + .05 || k2 < k * .35) continue; const cs = ((q.x - p.x) * (w.x - q.x) + (q.y - p.y) * (w.y - q.y)) / (k * k2 * ppm * ppm); if (cs < .55) continue; let al = 0; for (const [z, a, b] of [[p, p, q], [q, p, w], [w, q, w]]) if (z.ang !== undefined && z.long > 1.7 * z.wide) { let e = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) - z.ang) % Math.PI; if (e > Math.PI / 2) e = Math.PI - e; al += e < .35 ? .7 : e > .8 ? -.7 : 0; } seeds.push([(p.s ?? 1) + (q.s ?? 1) + (w.s ?? 1) + al + 2 * Math.min(1, k + k2) + ((U(w) - mid) * dir > .1 ? 1 : 0), [{ t, ...p }, { t: t + 1, ...q }, { t: t + 2, ...w }]]); } }
      seeds.sort((x, y) => y[0] - x[0]); // en un remate la bola salta medio metro por imagen: se encadenan las manchas que avanzan al mismo paso, boten o no por el camino
      const sigue = a3 => { const l = [...a3]; for (const d of [1, -1]) for (let falla = 0; falla < 2 && l.length < 9;) { const e = d > 0 ? l.at(-1) : l[0], o = d > 0 ? l.at(-2) : l[1], n = (e.t - o.t) * d, vx = (e.x - o.x) / n, vy = (e.y - o.y) / n, k = falla + 1, t = e.t + d * k; if (t < a || t > b) break; let m = null, md = .32; const paso = Math.hypot(vx, vy); for (const c of F[t]) { const ex = Math.abs(c.x - e.x - vx * k) / (Math.abs(vx) * k + 1), dy = (c.y - e.y) / (paso * k + 1), recto = Math.abs(dy - vy / (paso + 1)), ey = Math.min(recto, dy > -.75 && dy < .03 ? .08 : 9); if (ex > .32 || ey > .25 || !(c.long > 1.6 * c.wide)) continue; const z = ex + ey * .5; if (z < md) { md = z; m = c; } } if (!m) { falla++; continue; } falla = 0; d > 0 ? l.push({ t, ...m }) : l.unshift({ t, ...m }); } return l; };
      for (const [, tres] of seeds.slice(0, 16)) { const largo = !solo && Math.abs(tres[2].x - tres[0].x) > .4 * ppm ? sigue(tres) : tres, a3 = largo.length > 4 ? largo : tres, t0 = a3[0].t;
        for (let tb = t0 - .5; tb <= (a3 === tres ? t0 + 4 : a3.at(-1).t); tb += .75) { let i = tb < t0 + 1 ? 0 : 1; if (a3 !== tres) { i = 0; while (i < a3.length - 2 && a3[i + 1].t < tb) i++; } const p = a3[i], q = a3[i + 1], f = (tb - p.t) / (q.t - p.t), g0 = onPlane(cam.P, p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, BR); if (!g0 || g0[0] < -.4 || g0[0] > TL + .4 || g0[1] < -.5 || g0[1] > TW + .5 || (g0[0] - mid) * dir < -.35) continue;
          let m = lm(res(a3, 0, 4, 6), [Math.max(.05, Math.min(TL - .05, g0[0])), Math.max(.05, Math.min(TW - .05, g0[1])), tb, a3 === tres ? 9 * dir : Math.max(5, Math.min(20, Math.abs(q.x - p.x) / (q.t - p.t) / ppm * fps)) * dir, 0, -2.6, .85, .87, 4], a3 === tres ? 9 : 25); if (m.e > (a3 === tres ? 60 : 12 * a3.length)) continue; let s = m.p, P = a3, good = true;
          for (let k = 0; k < 3; k++) { const Q = []; for (let t = Math.max(a, t0 - 6); t <= Math.min(b, t0 + 9); t++) { const c = grab(s, t, (k < 1 ? .1 : .06) * ppm + 1 + (solo ? 0 : .13 * Math.hypot(s[3], s[4]) / fps * ppm)); if (c) Q.push(c); } if (Q.length < 3) { good = false; break; } m = lm(res(Q, 0, 4, 6), s, 22); s = m.p; P = Q; } if (!good) continue;
          P = P.filter(q => { const z = V(at(s, q.t)); return Math.hypot(z.x - q.x, z.y - q.y) < .035 * ppm + 1 + (solo ? 0 : .06 * Math.hypot(s[3], s[4]) / fps * ppm); }); let i0 = P.findIndex(q => q.t >= s[2] - 1); if (i0 < 0) i0 = P.length - 1; let lo = Math.max(0, i0), hi = lo; while (lo > 0 && P[lo].t - P[lo - 1].t <= 2) lo--; while (hi < P.length - 1 && P[hi + 1].t - P[hi].t <= 2) hi++; P = P.slice(lo, hi + 1); if (P.length < 4 && !(solo && P.length === 3 && P.every(c => (c.s ?? 1) > .55))) continue;
          m = redo(P, lm(res(P, 0, 4, 6), s, 25)); s = m.p; const pre = P.filter(q => q.t <= s[2]).length, post = P.length - pre, span = P[P.length - 1].t - P[0].t + 1, rms = Math.sqrt(P.reduce((z, q) => { const w = V(at(s, q.t)); return z + (w.x - q.x) ** 2 + (w.y - q.y) ** 2; }, 0) / P.length), reg = res([], 0, 4, 6)(s).reduce((z, v) => z + v * v, 0), A = at(s, P[0].t), B = at(s, P[P.length - 1].t), go = Math.hypot(A[0] - B[0], A[1] - B[1]);
          if (pre < 2 || post < 1 || P.length / span < .75 || rms > .014 * ppm + .5 || reg > 6 || Math.abs(s[3]) < 2.6 || Math.hypot(s[3], s[4], s[5]) > 26 || go < .7 || s[5] > -.5 || low(s)) continue;
          if (!solo && raro(P, s, rms)) continue; const Z = P.reduce((z, c) => z + Math.min(1, c.s ?? 1), 0) - rms / px - reg * .3 + Math.min(2, post) * .8 - (span - P.length) * .5; if (Z > minQ && (!win || Z > win.q)) win = { s, P, q: Z, dir, a: P[0].t, b: P[P.length - 1].t, tb: s[2], rms, post, pre, corto: 1 }; } }
      return win; };
    const sp = d => { const v = S.filter(h => h.dir === d && h.post && h.P.length > 5).map(h => Math.hypot(h.s[3], h.s[4], h.s[5])).sort((a, b) => a - b); return v.length > 2 ? v[v.length >> 1] : null; }; tip = { 1: sp(1), '-1': sp(-1) };
    // un golpe del que no se vio el bote se cambia por uno que sí lo explique
    for (let i = 0; i < S.length; i++) { const h = S[i], p = S[i - 1], n = S[i + 1]; if (h.post || (solo && h.dir !== (solo === 'I' ? 1 : -1))) continue; const w = find(Math.max(p ? p.tb + fps * .1 : 0, h.a - fps * .2), Math.min(n ? n.a - 1 : 1e9, h.tb + fps * .3), h.dir); if (w) S[i] = w; }
    for (let i = 0; i < S.length; i++) { const h = S[i], n = S[i + 1]; if (n && n.dir === h.dir && n.tb - h.tb < (solo ? 1.9 : 3.2) * fps) { const w = find(h.tb + fps * .1, n.a - 1, -h.dir); if (w) S.splice(++i, 0, w); } }
    // principio y final de cada serie: si juega solo, antes de cada vuelta del panel tuvo que golpear él
    if (solo) { const out = solo === 'I' ? 1 : -1; for (let i = 0; i < S.length; i++) { const h = S[i], p = S[i - 1], n = S[i + 1]; if (h.dir === out) { if (!n || n.tb - h.tb > fps * 1.1) { const w = find(h.b + 1, Math.min(n ? n.a - 1 : 1e9, h.tb + fps * .9), -out); if (w && w.P.length > 4) S.splice(++i, 0, w); } continue; } if (!p || h.tb - p.tb > fps) { const w = find(Math.max(p ? p.b + 2 : 0, h.a - fps * .75), h.a - 1, out); if (w) { S.splice(i, 0, w); i++; } } if (!n || n.tb - h.tb > fps) { const w = find(h.tb + fps * .1, Math.min(n ? n.a - 1 : 1e9, h.tb + fps * 1.1), out); if (w) S.splice(++i, 0, w); } } }
    // en un partido, tras una bola buena suele haber otra: se busca mientras siga apareciendo
    if (!solo) { for (let i = 0; i < S.length; i++) { const h = S[i], n = S[i + 1]; if (!h.post || (n && n.dir !== h.dir && n.tb - h.tb < 2.3 * fps)) continue; const w = find(h.tb + fps * .1, Math.min(n ? n.a - 1 : 1e9, h.tb + fps * 1.2), -h.dir, EXT); if (w) S.splice(i + 1, 0, w); }
      for (let i = 0; i < S.length; i++) { const h = S[i], p = S[i - 1]; if (p && p.dir !== h.dir && h.tb - p.tb < 2.3 * fps) continue; const w = find(Math.max(p ? p.b + 2 : 0, h.a - fps), h.a - 1, -h.dir, EXT); if (w) { S.splice(i, 0, w); i--; } } }
    tip = null;
  }
  for (const h of S) if (!h.post) { const m = lm(res(h.P, true), h.s, 25), [X, Y] = m.p; h.edge = Math.max(Math.max(-X, X - TL) * .04 / tX, Math.max(-Y, Y - TW) * .04 / tY); if (h.edge > (tY > .05 ? .1 : .06) && h.edge < 3) { h.out = true; h.s = m.p; h.tb = m.p[2]; } }      // sin bote visto: quizá se fue fuera
  return { S, H, at, res };
}
function strokePoints(r, D, C, all, solo) {          // de los golpes encontrados, los puntos
  const { S, at, res } = wholeStrokes(r, D, C, all, solo), fps = D.fps, mid = TL / 2, opp = b => b === 'I' ? 'D' : 'I', G = [], ck = chainFit(S, at, res, r.cam, fps, D.on, D.ts ? t => { let a = 0, b = D.ts.length - 1; while (b - a > 1) { const m = a + b >> 1; D.ts[m] <= t ? a = m : b = m; } return a + (t - D.ts[a]) / (D.ts[b] - D.ts[a]); } : t => t * fps - 1, solo); let g = null;
  const globo = h => h.s[5] < -4;      // cae desde muy alto: es la respuesta a un remate, aunque el remate no se haya visto
  const serve = (h, back = 2, low = .06) => { for (let t = h.a + 2; t >= h.a - back; t -= .25) { const q = at(h.s, t); if (q[2] < low && (q[0] - mid) * h.dir < -.1 && q[0] > -.1 && q[0] < TL + .1) return true; } return false; };
  for (const h of S) { const dt = g && (h.tb - g[g.length - 1].tb) / fps; if (g && (dt < (solo ? 1.3 : 1.7) || (!solo && (dt < 2.5 && h.dir !== g[g.length - 1].dir || dt < 3.4 && globo(h)) && !serve(h)))) g.push(h); else G.push(g = [h]); }
  return G.filter(g => g.length > 1 || (serve(g[0], fps * .16, .09) && g[0].q > 5)).map(g => { const shots = [], sv = serve(g[0]), first = g[0].dir > 0 ? 'I' : 'D';
    if (!sv) shots.push({ by: opp(first), t: Math.max(0, g[0].a / fps - .5), land: null, path: [], hid: true });
    for (const h of g) { const by = h.dir > 0 ? 'I' : 'D', l = shots[shots.length - 1]; if (l && l.by === by) shots.push({ by: opp(by), t: ((l.tl || l.t) + h.a / fps) / 2, land: null, path: [], hid: true });
      const T0 = h.hit ?? h.a, T1 = h.out ? h.b : Math.max(h.b, h.tb, h.end ?? 0), q = at(h.s, T0), o = { by, t: T0 / fps, land: [Math.max(0, Math.min(TL, h.s[0])), Math.max(0, Math.min(TW, h.s[1]))], tl: h.tb / fps, speed: Math.hypot(q[3], q[4], q[5]) * 3.6, path: [] }; if (!solo && o.speed > 130) delete o.speed; if (h.hit !== undefined) o.hit = 1; else if (solo && h.post) { let t = h.a; const e = h.dir > 0 ? 0 : TL; for (let k = 0; k < 40 && (at(h.s, t)[0] - e) * h.dir > 0; k++) t -= .25; o.speed = kmh(at(h.s, t)); }      // si empezó a verse tarde, se lleva hasta la línea de fondo de quien golpea
      if (h.hit === undefined && h.end === undefined && h.P.length < 7) o.apr = 1; if (solo === by && h.P.length > 7 && h.post) o.mag = +h.s[8].toFixed(1); if (!h.post) { o.guess = true; if (h.out) { o.land = null; delete o.guess; delete o.tl; } }
      for (let t = T0; t < T0 + 200; t = Math.floor(t + 1 + 1e-9)) { const T = Math.min(t, T1), [x, y] = proj(r.cam.P, at(h.s, T)); o.path.push(rp(T / fps, x, y, kmh(at(h.s, T)))); if (t < h.tb && Math.floor(t + 1 + 1e-9) > h.tb && h.tb < T1) { const [u, v] = proj(r.cam.P, at(h.s, h.tb)); for (const e of [0, 1e-3]) o.path.push(rp(h.tb / fps, u, v, kmh(at(h.s, h.tb + e)))); } if (T >= T1) break; }
      for (let t = T0; t < h.tb; t += .2) { const z = at(h.s, t); if ((z[0] - mid) * h.dir >= 0) { const c = (z[2] - .1525) * 100; if (t > T0) o.net = Math.max(0, c); break; } }
      shots.push(o); }
    const l = g[g.length - 1], by = l.dir > 0 ? 'I' : 'D'; return { t0: Math.max(0, shots[0].t), t1: (l.out ? l.b : Math.max(l.b, l.tb, l.end ?? 0)) / fps, server: shots[0].by, n: shots.length, win: l.out ? opp(by) : by, how: l.out ? 'fuera' : shots.length === 1 ? 'saque directo' : 'golpe ganador', sure: false, noServe: !sv, shots }; });
}
if (typeof module !== 'undefined') Object.assign(module.exports, { analyse });
/* Quién está en cada lado en cada punto, por el color de la ropa. Pone p.f = 0 (como al principio) o 1 (han cambiado de campo).
   Devuelve false si visten tan parecido que no se les distingue: entonces se deduce del marcador. */
function whoIsWho(points, ropa) {
  for (const p of points) delete p.f; if (!ropa?.length || points.length < 3) return false; const norm = h => { const s = h.reduce((a, b) => a + b, 0); return s > 60 ? h.map(v => v / s) : null; }, L1 = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / 2, avg = l => l[0].map((_, i) => l.reduce((s, h) => s + h[i], 0) / l.length);
  const Q = points.map(p => { const w = ropa.filter(z => z[0] > p.t0 - 1.5 && z[0] < p.t1 + .4), h = k => w.length ? norm(Array.from({ length: 64 }, (_, i) => w.reduce((s, z) => s + z[k][i], 0))) : null; return { p, I: h(1), D: h(2) }; }), ok = Q.filter(q => q.I && q.D); if (ok.length < Math.max(3, points.length * .6)) return false;
  let A = avg(ok.slice(0, 4).map(q => q.I)), B = avg(ok.slice(0, 4).map(q => q.D)), S = ok.map(() => 0); for (let it = 0; it < 5; it++) {
    const c = ok.map(q => [L1(q.I, A) + L1(q.D, B), L1(q.I, B) + L1(q.D, A)]), V = [[c[0][0], c[0][1] + .4]], K = []; for (let i = 1; i < c.length; i++) { const o = [0, 1].map(s => { const a = V[i - 1][s], b = V[i - 1][1 - s] + .5; return a <= b ? [a, s] : [b, 1 - s]; }); V.push(o.map((z, s) => z[0] + c[i][s])); K.push(o.map(z => z[1])); }
    let s = V.at(-1)[0] <= V.at(-1)[1] ? 0 : 1; S = [s]; for (let i = K.length - 1; i >= 0; i--) { s = K[i][s]; S.unshift(s); } const a = ok.map((q, i) => S[i] ? q.D : q.I), b = ok.map((q, i) => S[i] ? q.I : q.D); A = avg(a); B = avg(b); }
  const mar = ok.map((q, i) => { const d = [L1(q.I, A) + L1(q.D, B), L1(q.I, B) + L1(q.D, A)]; return d[1 - S[i]] - d[S[i]]; }).sort((a, b) => a - b); if (globalThis.WHO) console.log('ropa', L1(A, B).toFixed(2), mar.map(v => v.toFixed(2)).join(' ')); if (L1(A, B) < .22 || mar[Math.floor(mar.length * .15)] < .08) return false;
  const f0 = S[0]; ok.forEach((q, i) => q.p.f = S[i] ^ f0); points.forEach((p, i) => { if (p.f === undefined) p.f = points[i - 1]?.f ?? 0; }); return true;
}
if (typeof module !== 'undefined') Object.assign(module.exports, { whoIsWho });
