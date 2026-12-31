/* Práctica de saque: sigue la bola desde que sale de la mano hasta que la golpea la pala.
   Mientras está en el aire solo la frenan la gravedad y el aire, así que su propia caída da la escala (píxeles por metro)
   y la vertical. Por eso no hace falta ver la mesa: vale grabar de lado o desde detrás. */
if (typeof require !== 'undefined') Object.assign(globalThis, require('./vision.js'), require('./geom.js'));
const VT = Math.sqrt(9.81 / .126), LV = VT * VT / 9.81;      // velocidad límite de la bola
const cae = d => { const a = Math.abs(d) * 9.81 / VT; return d > 0 ? LV * Math.log(Math.cosh(a)) : -LV * Math.log(Math.cos(Math.min(1.35, a))); };      // metros por debajo del punto más alto, d segundos después (o antes)

/* Segunda búsqueda de bola, con más separación entre imágenes (0,1 s): arriba del todo la bola casi se para y comparando imágenes seguidas no se ve */
function lentas(W, H, fps) {
  const m = Math.max(1, Math.round(fps / 60)), k = Math.max(1, Math.round(.1 * fps / m)), find = BallFinder(W, H, { thr: 13, keep: 45, core: 1 }), ring = [], C = [], ts = []; let n = 0;
  return { C, ts, fps: fps / m, push(q, lleva, ref) { if (n++ % m) return; ring.push(q); if (ring.length > 2 * k + 1) ring.shift(); if (ring.length < 2 * k + 1) return; const c = ring[k]; C.push(ring[0].ok && c.ok && ring[2 * k].ok ? find(lleva(ring[0], c, 0), c.g, lleva(ring[2 * k], c, 1), c.rgba).map(z => ref ? ref(c, z) : z).map(z => ({ x: +z.x.toFixed(1), y: +z.y.toFixed(1), wide: +z.wide.toFixed(1), long: +z.long.toFixed(1), w: Math.round(z.w), c: +z.c.toFixed(2) })) : []); ts.push(c.t); } };
}

const med0 = l => { const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; };
function findTosses(D, cam) {                  // D: { C, ts, fps, W, H, on }
  const { C, ts, fps } = D, N = C.length, out = []; if (N < fps * .4) return out; const up0 = -Math.PI / 2;
  // desde detrás los dos extremos de la mesa caen casi en la misma vertical y no se sabe en cuál está el jugador: ahí la escala sale solo de la bola
  if (cam) { const [a, b] = [0, TL].map(X => proj(cam.P, [X, TW / 2, 0])); if (Math.abs(b[0] - a[0]) < 1.1 * Math.abs(b[1] - a[1])) cam = null; }
  const esc = cam ? (() => { const L = [-.35, TL + .35].map(X => { const a = proj(cam.P, [X, TW / 2, .2]), b = proj(cam.P, [X, TW / 2, .9]); return { x: a[0], s: Math.hypot(a[0] - b[0], a[1] - b[1]) / .7, w: cam.P[2][0] * X + cam.P[2][1] * TW / 2 + cam.P[2][2] * .5 + cam.P[2][3] }; }).filter(z => z.w > .3); return L.length ? x => L.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a).s : null; })() : null;
  const G = C.map(l => l.filter(z => z.c > .4 && z.long < 7 * z.wide).map(z => ({ x: z.x, y: z.y, wide: z.wide, long: z.long, q: z.c * Math.min(1, z.w / 40), s: esc ? esc(z.x) : z.wide / .04 })).filter(z => !esc || (z.wide > .015 * z.s && z.wide < .11 * z.s)).sort((a, b) => b.q - a.q).slice(0, 24));
  const at = (p, i) => { const d = (i - p[2]) / fps, b = cae(d) * p[3], c = Math.cos(p[5]), s = Math.sin(p[5]), v = p[4] * p[3] * d; return [p[0] + v * c - b * s, p[1] + v * s + b * c]; };      // [x, y del punto más alto, su fotograma, px por metro, velocidad lateral m/s, inclinación]
  const coge = (p, R, a, b) => { const l = []; for (let i = Math.max(0, Math.ceil(a)); i <= Math.min(N - 1, b); i++) { const [x, y] = at(p, i); let m = null, md = R; for (const z of G[i]) { const d = Math.hypot(z.x - x, z.y - y); if (d < md) { md = d; m = z; } } if (m) l.push({ i, ...m, d: md }); } return l; };
  const res = (l, s0, libre) => p => { const px = Math.max(.7, .006 * p[3]), o = []; for (const z of l) { const [x, y] = at(p, z.i), d = Math.hypot(x - z.x, y - z.y) / px, w = d > 2.5 ? Math.sqrt(2.5 / d) : 1; o.push((x - z.x) / px * w, (y - z.y) / px * w); } o.push(Math.log(p[3] / s0) / (esc ? .15 : .35), p[4] / 1.2, p[5] / (libre ? .06 : .02)); return o; };
  // tras el golpe la bola sale disparada: dos o tres manchas seguidas que se alejan deprisa de donde acabó la caída
  const salida = h => { const s = h.P[3]; let best = null; for (let i = h.b; i <= Math.min(N - 3, h.b + .24 * fps); i++) { const [x, y] = at(h.P, i); for (const p of G[i + 1]) { const d = Math.hypot(p.x - x, p.y - y) / s; if (d > .55 || p.y < y - .3 * s) continue; for (const q of G[i + 2]) { const vx = (q.x - p.x) / s * fps, vy = (q.y - p.y) / s * fps, v = Math.hypot(vx, vy); if (v < 1.6 || v > 14 || Math.abs(vx) < .8) continue; const e = Math.hypot(p.x - (q.x - p.x) - x, p.y - (q.y - p.y) - y) / s; if (e > .25) continue; const r = i + 3 < N && G[i + 3].some(z => Math.hypot(z.x - 2 * q.x + p.x, z.y - 2 * q.y + p.y) < .12 * s + .25 * Math.hypot(q.x - p.x, q.y - p.y)), n = (r ? 2 : 1) - e * 2 - (i - h.b) / fps * 2 + Math.min(p.q, q.q); if (!best || n > best.n) best = { n, i, v, vx, r }; } } } return best; };
  // ¿venía de un bote? Entonces antes de subir estaba bajando, como en un espejo
  const viene = h => { const [x0, y0] = at(h.P, h.a), s = h.P[3]; let n = 0, y1 = y0 - .02 * s; for (const d of [.05, .09, .13, .17]) { const k = Math.max(1, Math.round(d * fps)), i = h.a - k; if (i < 0) break; const [x, y] = at(h.P, h.a + k), z = G[i].filter(z => z.y < y1 && z.y > y - .3 * s && z.y < y + .05 * s && Math.abs(z.x - (2 * x0 - x)) < .1 * s + 1).sort((a, b) => b.q - a.q)[0]; if (z) { n++; y1 = z.y; } } return n > 1; };
  // con la cámara de lado, se saca desde detrás de la mesa, no desde el medio
  const eje = cam && [0, TL].map(X => proj(cam.P, [X, TW / 2, .3])), dentro = h => { if (!eje || Math.abs(eje[1][0] - eje[0][0]) < 1.2 * Math.abs(eje[1][1] - eje[0][1])) return false; const u = (at(h.P, h.b)[0] - eje[0][0]) / (eje[1][0] - eje[0][0]); return u > .2 && u < .8; };
  const d1 = Math.max(2, Math.round(.1 * fps)), H = [], usado = new Set(), paso = Math.max(1, Math.round(fps / 30));
  for (let i = 0; i + 2 * d1 < N; i += paso) for (const p of G[i]) for (const q of G[i + d1]) {
    const s0 = Math.sqrt(p.s * q.s), dx = (q.x - p.x) / s0, dy = (q.y - p.y) / s0, T = d1 / fps; if (Math.abs(dx) > .16 || dy > .5 || dy < -.5) continue; if (usado.has(i * 1e6 + Math.round(p.x) * 1e3 + Math.round(p.y))) continue;
    for (const k of esc ? [.85, 1, 1.18] : [.65, .85, 1.1, 1.45]) {
      const s = s0 * k, v = dy / k / T, vm = v - 9.81 * T / 2, ta = i - vm / 9.81 * fps; if (ta < i - .75 * fps || ta > i + .75 * fps) continue; const c = [p.x + (q.x - p.x) / d1 * (ta - i), p.y - cae((i - ta) / fps) * s, ta, s, (q.x - p.x) / s / T, 0], R = .035 * s + 1.5;
      const r = G[i + 2 * d1].some(z => { const [x, y] = at(c, i + 2 * d1); return Math.hypot(z.x - x, z.y - y) < R * 1.5; }) || (i >= d1 && G[i - d1].some(z => { const [x, y] = at(c, i - d1); return Math.hypot(z.x - x, z.y - y) < R * 1.5; })); if (!r) continue;
      let P = c, l = coge(P, R, ta - .4 * fps, ta + .55 * fps); if (l.length < Math.max(5, .16 * fps)) continue; let e = null, bien = true;
      for (let vez = 0; vez < 4; vez++) { e = lm(res(l, s0, vez > 1), P, 14); P = e.p; if (!(P[3] > 0) || Math.abs(P[4]) > 2.5) { bien = false; break; } l = coge(P, (vez < 1 ? .045 : .022) * P[3] + .8, P[2] - .6 * fps, P[2] + .75 * fps);
        let m = l.findIndex(z => z.i >= P[2]); if (m < 0) m = l.length - 1; let a = m, b = m; const hueco = .13 * fps + 1; while (a > 0 && l[a].i - l[a - 1].i <= Math.max(2, .06 * fps)) a--; while (b < l.length - 1 && l[b + 1].i - l[b].i <= hueco) b++; l = l.slice(a, b + 1); if (l.length < Math.max(5, .16 * fps)) { bien = false; break; } }
      if (!bien) continue; const a = l[0].i, b = l.at(-1).i, sube = cae((a - P[2]) / fps) , baja = cae((b - P[2]) / fps), rms = Math.sqrt(l.reduce((z, q) => z + q.d ** 2, 0) / l.length) / P[3], den = l.length / (b - a + 1);
      if (P[2] < a + .05 * fps || P[2] > b - .05 * fps || sube < .06 || baja < .06 || sube + baja < .3 || den < .5 || rms > .014 + .8 / P[3] || Math.abs(Math.log(P[3] / s0)) > (esc ? .4 : .8)) continue;
      l.forEach(z => usado.add(z.i * 1e6 + Math.round(z.x) * 1e3 + Math.round(z.y))); H.push({ P, l, a, b, sube, baja, rms, den, q: l.length / fps * 30 * Math.min(1, l.reduce((z, c) => z + c.q, 0) / l.length * 1.6) * den - rms * 300 }); break; } }
  H.sort((x, y) => y.q - x.q); const S = []; for (const h of H) if (h.q > 4 && !S.some(z => h.a < z.b + .15 * fps && h.b > z.a - .15 * fps)) S.push(h);
  // ¿en qué instante exacto sale de la mano? Antes de soltarla la mano la empuja, así que va por encima de la curva de caída libre; se busca dónde se separan
  const suelta = h => {                        // curva y empujón de la mano se ajustan a la vez, probando cada posible instante
    const P0 = h.P, s = P0[3], w0 = med0(h.l.filter(z => z.i > h.a + .05 * fps).map(z => z.wide)), E = []; let px = 0, e0 = 0; for (let i = h.a + Math.round(.05 * fps); i >= Math.max(0, h.a - .1 * fps); i--) { const [x, y] = at(P0, i); let m = null, md = 1e9; for (const z of G[i]) { const lat = Math.abs(z.x - x - px), e = y - z.y; if (lat > .05 * s + 1.5 || e < e0 - .03 * s - 1 || e > e0 + .1 * s + 1) continue; const d = lat + Math.abs(e - e0) * .5; if (d < md) { md = d; m = { ...z, i, e, dx: z.x - x }; } } if (m) { E.push(m); px = m.dx * .7; e0 = m.e; } else if (E.length && E.at(-1).i - i > Math.max(1, .05 * fps)) break; }
    // una mancha mucho más gorda que la bola es la bola con la mano: no sirve para medir, pero dice que aún no la ha soltado
    const mano = Math.max(-1, ...E.filter(z => z.wide > 1.45 * w0).map(z => z.i)), L = [...E.reverse().filter(z => z.wide <= 1.45 * w0 && z.wide >= .6 * w0), ...h.l.filter(z => z.i > h.a + Math.round(.05 * fps))]; let best = null, z0 = null; const paso = Math.max(.34, fps / 90);
    for (let t = Math.max(h.a - .06 * fps, mano < h.a + .1 * fps ? mano + .3 : -1); t < P0[2] - .05 * fps; t += paso) {
      const f = p => { const o = [], q = Math.max(.6, .005 * p[3]); for (const z of L) { let [x, y] = at(p, z.i); const d = (t - z.i) / fps; if (d > 0) y -= Math.max(5, p[6]) / 2 * d * d * p[3]; const D = Math.hypot(x - z.x, y - z.y) / q, w = D > 3 ? Math.sqrt(3 / D) : 1; o.push((x - z.x) / q * w, (y - z.y) / q * w); } o.push(Math.log(p[3] / s) / .15, p[4] / 1.2, p[5] / .06, (p[6] - 30) / 15); return o; };
      const m = lm(f, z0 || [...P0, 30], z0 ? 6 : 20); z0 = m.p; m.e += 2.5 * Math.max(0, L[0].i - t - .5);      // si ya volara libre, se la vería
      if (t > h.a + .16 * fps && best && m.e > best.e + 30) break; if (!best || m.e < best.e - 1e-3) best = { e: m.e, t, p: m.p }; }
    if (best && best.t > h.a - .06 * fps - .01) { h.P = best.p.slice(0, 6); h.sale = best.t; h.duda = !L.some(z => z.i < best.t - .5); } };
  for (const h of S) { h.anc = med0(h.l.map(z => z.wide)) / .04 / h.P[3]; h.golpe = salida(h); h.bota = viene(h); }
  S.sort((x, y) => x.a - y.a); if (globalThis.DBGS) globalThis.DBGS(H, S, at);
  return S.filter(h => h.q > 9 && h.rms < .008 + .25 / h.P[3] && h.den > .7 && h.anc > .55 && h.anc < 2 && !h.bota && !dentro(h) && h.baja > .1).map(h => { suelta(h); return cierra(h, at, D); });
}
function cierra(h, at, D) {                    // de la curva a las medidas
  const { ts, fps, on } = D, P = h.P, T = i => { const a = Math.max(0, Math.min(ts.length - 1, Math.floor(i))), b = Math.min(ts.length - 1, a + 1); return ts[a] + (ts[b] - ts[a]) * Math.max(0, i - a); };
  // el golpe: lo que se oye justo después de perder la bola; si no hay sonido, cuando sale disparada
  let fin = h.golpe && h.golpe.r ? Math.max(h.b, h.golpe.i) : h.b, oido = false; if (on) { const t0 = T(h.b), k = on.filter(o => o[0] > t0 - .03 && o[0] < t0 + .28 && o[1] > 1.4).sort((a, b) => b[1] - a[1])[0]; if (k) { fin = Math.max(h.b, h.b + (k[0] - t0) * fps); oido = true; } }
  const a0 = h.sale ?? h.a, d0 = (a0 - P[2]) / fps, d1 = (fin - P[2]) / fps, alto = cae(d0), lado = -P[4] * d0;
  const via = []; for (let i = a0; ; i = Math.min(fin, Math.floor(i + 1 + 1e-9))) { const [x, y] = at(P, i); via.push([+T(i).toFixed(3), +x.toFixed(1), +y.toFixed(1)]); if (i >= fin) break; }
  return { t0: T(a0), ta: T(P[2]), t1: T(fin), alto, lado, ang: Math.atan2(lado, alto) * 180 / Math.PI, vx: P[4], baja: cae(Math.max(0, d1)), total: P[4] * (d1 - d0), err: Math.abs(9.81 * d0) / fps * (h.duda ? .9 : .5), px: P[3], incl: P[5], sale: at(P, a0).map(v => +v.toFixed(1)), pico: [P[0], P[1]].map(v => +v.toFixed(1)), oido, via };
}
if (typeof module !== 'undefined') module.exports = { findTosses, lentas, cae };
