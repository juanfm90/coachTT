importScripts('vision.js', 'geom.js', 'rally.js', 'cadena.js', 'stab.js', 'decode.js', 'sonido.js', 'saque.js'); let stop = false, D = null, modo = null;
function track(a, b) { const o = []; let l = -1; D.ts.forEach((t, i) => { if (t < a || t > b || t - l < .06) return; l = t; o.push([+t.toFixed(3), ...D.Ms[i].slice(0, 8).map((v, k) => +v.toPrecision(k > 5 ? 3 : 6))]); }); return o; }   // cómo se movía la cámara durante el punto
globalThis.avisa = p => postMessage({ type: 'calcula', p });      // en un partido largo, los últimos cálculos tardan
const send = r => postMessage({ type: 'fin', r });
function result(quad) { let q = quad || D.quad, r = q ? analyse(Object.assign(D, { modo }), q) : { points: [] }; const da = r => r.points.reduce((n, p) => n + p.shots.length, 0) + (r.loose || []).length;
  if (!quad && !D.L && D.otras && da(r) < 3) for (const z of D.otras) { const s = analyse(D, z); if (da(s) > da(r) + 2) { r = s; q = z; } }      // sin bola, quizá la mesa era otra
  const ts = D.ts, T = f => { const i = Math.max(0, Math.min(ts.length - 1, f * D.fps)), a = Math.floor(i), b = Math.min(ts.length - 1, a + 1); return +(ts[a] + (ts[b] - ts[a]) * (i - a)).toFixed(3); };
  const fixT = l => { for (const s of l) { s.t = T(s.t); if (s.tl) s.tl = T(s.tl); for (const z of s.path) z[0] = T(z[0]); } }; for (const p of r.points) { p.t0 = T(p.t0); p.t1 = T(p.t1); fixT(p.shots); if (D.Ms) p.M = track(p.t0 - 1, p.t1 + 1.2); } fixT(r.loose || []);
  const cc = r.cam && r.cam.C, side = cc ? Math.abs(cc[0] - TL / 2) / Math.max(.3, Math.min(Math.abs(cc[1]), Math.abs(cc[1] - TW))) : 0;
  let saques, malaMesa = false; if (D.L) { const cam = r.cam || null; saques = findTosses({ ...D.L, W: D.W, H: D.H, on: D.on }, cam); const mal = saques.mesa === false && !quad; delete saques.mesa; if (mal) { r = { points: [] }; malaMesa = true; }      // la caída de la bola dice que eso no era la mesa
    for (const s of saques) { const c = mal || side > 1.6 ? null : cam && proj(cam.P, [TL / 2, TW / 2, 0]); if (c) s.mesa = Math.sign(c[0] - s.sale[0]); if (D.Ms) s.M = track(s.t0 - .5, s.t1 + 1); } }
  const ident = modo !== 'entreno' && whoIsWho(r.points, D.ropa); const Qm = r.cam && [[TL / 2, 0], [TL / 2, TW], [0, TW / 2], [TL, TW / 2]].map(([x, y]) => proj(r.cam.P, [x, y, 0])), canto = !!Qm && side <= 1.6 && Math.hypot(Qm[0][0] - Qm[1][0], Qm[0][1] - Qm[1][1]) < .12 * Math.hypot(Qm[2][0] - Qm[3][0], Qm[2][1] - Qm[3][1]);
  return { ident, saques, canto, solo: r.solo || null, panel: !!(r.panel && r.panel.ok > 2), mano: !!D.Ms, points: r.points, loose: r.loose || [], quad: r.cam ? r.cam.quad : malaMesa ? null : q, W: D.W, H: D.H, nat: D.nat, dur: D.dur, fps: Math.round(D.fps), other: D.other, slow: !!D.slow, low: !!r.low, view: side > 1.6 ? 'fondo' : 'lado', table: !!r.cam }; }
onmessage = async e => { const m = e.data; if (m.modo) modo = m.modo;
  if (m.type === 'para') { stop = true; return; }
  if (m.type === 'mesa') { if (D) { D.quad = m.quad; send(result(m.quad)); } return; }
  if (m.type === 'modo') { if (D) send(result()); return; }
  if (m.type === 'datos') { return calcula(async () => null, m.D); }
  let r, err; try { stop = false; const v = await openMp4(m.file); if (v) r = await analyseMp4(v, x => { if (x.type === 'motivo') err = x.t; else postMessage(x, x.bg ? [x.bg.buffer] : []); }, () => stop, m.saque); else err = 'no reconozco este tipo de fichero'; } catch (e) { r = null; err = String(e?.message || e); }
  if (r?.stop) return; if (!r) return postMessage({ type: 'planb', err }); calcula(() => soundHits(m.file, () => stop), r); };
async function calcula(oye, r) { try { D = r; D.on = await oye(); postMessage({ type: 'calcula' }); send(result()); } catch (e) { postMessage({ type: 'error', err: String(e?.message || e) }); } }
