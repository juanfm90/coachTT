importScripts('vision.js', 'geom.js', 'rally.js', 'cadena.js', 'stab.js', 'decode.js', 'sonido.js'); let stop = false, D = null, modo = null;
function track(a, b) { const o = []; let l = -1; D.ts.forEach((t, i) => { if (t < a || t > b || t - l < .06) return; l = t; o.push([+t.toFixed(3), ...D.Ms[i].slice(0, 8).map((v, k) => +v.toPrecision(k > 5 ? 3 : 6))]); }); return o; }   // cómo se movía la cámara durante el punto
globalThis.avisa = p => postMessage({ type: 'calcula', p });      // en un partido largo, los últimos cálculos tardan
const send = r => postMessage({ type: 'fin', r });
function result(quad) { const q = quad || D.quad, r = q ? analyse(Object.assign(D, { modo }), q) : { points: [] }, ts = D.ts, T = f => { const i = Math.max(0, Math.min(ts.length - 1, f * D.fps)), a = Math.floor(i), b = Math.min(ts.length - 1, a + 1); return +(ts[a] + (ts[b] - ts[a]) * (i - a)).toFixed(3); };
  const fixT = l => { for (const s of l) { s.t = T(s.t); if (s.tl) s.tl = T(s.tl); for (const z of s.path) z[0] = T(z[0]); } }; for (const p of r.points) { p.t0 = T(p.t0); p.t1 = T(p.t1); fixT(p.shots); if (D.Ms) p.M = track(p.t0 - 1, p.t1 + 1.2); } fixT(r.loose || []);
  const ident = modo !== 'entreno' && whoIsWho(r.points, D.ropa); const c = r.cam && r.cam.C, side = c ? Math.abs(c[0] - TL / 2) / Math.max(.3, Math.min(Math.abs(c[1]), Math.abs(c[1] - TW))) : 0;
  return { ident, solo: r.solo || null, parece: modo === 'partido' && !!r.parece, panel: !!(r.panel && r.panel.ok > 2), mano: !!D.Ms, points: r.points, loose: r.loose || [], quad: r.cam ? r.cam.quad : q, W: D.W, H: D.H, nat: D.nat, dur: D.dur, fps: Math.round(D.fps), other: D.other, slow: !!D.slow, low: !!r.low, view: side > 1.6 ? 'fondo' : 'lado', table: !!r.cam }; }
onmessage = async e => { const m = e.data; if (m.modo) modo = m.modo;
  if (m.type === 'para') { stop = true; return; }
  if (m.type === 'mesa') { if (D) { D.quad = m.quad; send(result(m.quad)); } return; }
  if (m.type === 'modo') { if (D) send(result()); return; }
  if (m.type === 'datos') { D = m.D; return send(result()); }
  try { stop = false; const v = await openMp4(m.file), r = v && await analyseMp4(v, x => postMessage(x, x.bg ? [x.bg.buffer] : []), () => stop); if (!r) return postMessage({ type: 'planb' }); if (r.stop) return; D = r; D.on = await soundHits(m.file, () => stop); postMessage({ type: 'calcula' }); send(result()); } catch (err) { postMessage({ type: 'planb', err: String(err && err.message || err) }); } };
