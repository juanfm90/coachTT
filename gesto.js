/* Mecánica de cada golpe a partir de las posturas: brazo de la pala, velocidad y aceleración de la mano, ángulos y derecha o revés.
   Cada postura trae w: hombros, codos, muñecas y caderas en 3D (mm, izquierda y derecha); l: 21 puntos en la imagen; e: píxeles por metro; a: ángulos. */
const gMed = a => { const s = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); return s.length ? s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 : null; };
const gQ = (a, p) => { const s = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y); if (!s.length) return null; const i = (s.length - 1) * p, k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); };
const gJ = (w, i) => [w[3 * i] / 1000, w[3 * i + 1] / 1000, w[3 * i + 2] / 1000];
function handTrack(F, h, cam) {                // velocidad de una mano (m/s): en la imagen si se conoce la escala, si no en 3D
  return F.map((f, i) => { let j = i - 1, k = i + 1; while (j > 0 && f.t - F[j].t < .024) j--; while (k < F.length - 1 && F[k].t - f.t < .024) k++; const a = F[j], b = F[k]; if (!a || !b || b.t - a.t > .1 || b.t - a.t < .03) return null; const d3 = Math.hypot(...gJ(b.w, 4 + h).map((v, k) => v - gJ(a.w, 4 + h)[k])); let v = d3; if (f.e > 0) { const p = cam(a.t, a.l[7 + h]), q = cam(b.t, b.l[7 + h]); if (p && q) v = (Math.hypot(p[0] - q[0], p[1] - q[1]) / f.e + d3) / 2; } return v / (b.t - a.t); });
}
const lateral = (w, h) => { const r = gJ(w, h), o = gJ(w, 1 - h), p = gJ(w, 4 + h), x = r.map((v, k) => v - o[k]), n = Math.hypot(...x) || 1; return p.reduce((s, v, k) => s + (v - (r[k] + o[k]) / 2) * x[k], 0) / n / n; };      // 0,5 = a la altura del hombro de la pala; -0,5 = del otro
function oneStroke(F, t, h, cam) {             // F: posturas del jugador alrededor del golpe
  const W = F.filter(f => f.t > t - .5 && f.t < t + .32); if (W.length < 5) return null; const v = handTrack(W, h, cam); let k = -1; W.forEach((f, i) => { if (v[i] != null && f.t > t - .16 && f.t < t + .17 && (k < 0 || v[i] > v[k])) k = i; }); if (k < 0) return null;
  const near = W.slice(Math.max(0, k - 2), k + 3), vis = gMed(near.map(f => f.l[7 + h][2])), top = v[k], P = W[k]; let j = k; for (let i = k - 1; i >= 0 && P.t - W[i].t < .34; i--) if (v[i] != null && v[i] < v[j]) j = i; const dt = P.t - W[j].t;
  const at = (a, b) => gMed(W.filter(f => f.t - P.t >= a && f.t - P.t <= b).map(f => lateral(f.w, h))), b0 = at(-.17, -.045), b1 = at(.045, .17), see = (...i) => i.every(q => P.l[q][2] > .5), kn = [see(11, 13, 15), see(12, 14, 16)], ang = P.a;
  return { t: +P.t.toFixed(3), v: +top.toFixed(1), v0: +(v[j] ?? 0).toFixed(1), ac: dt > .03 ? Math.round((top - v[j]) / dt) : null, dur: dt > .03 ? +dt.toFixed(2) : null, vis: +vis.toFixed(2), giro: b0 != null && b1 != null ? +(b1 - b0).toFixed(2) : null, codo: see(3 + h, 5 + h, 7 + h) ? ang.codo[h] : null, hombro: see(5 + h, 3 + h, 11 + h) ? ang.hombro[h] : null, rodilla: kn[0] && kn[1] ? Math.min(...ang.rodilla) : kn[0] ? ang.rodilla[0] : kn[1] ? ang.rodilla[1] : null, tronco: see(3, 4) && (see(11) || see(12)) ? ang.tronco : null };
}
/* posturas: [{t, who:[{by,w,l,e,a}]}]; golpes: [{by,t}]. Devuelve el brazo de la pala de cada lado y la mecánica de cada golpe */
function gestures(poses, shots, camOf, fixed = {}) {
  const S = {}, out = shots.map(() => null), brazo = {}; for (const by of ['I', 'D']) S[by] = poses.map(z => { const q = z.who.find(w => w.by === by) || (z.who.length === 1 && !z.who[0].by ? z.who[0] : null); return q?.w && { t: z.t, ...q }; }).filter(Boolean);
  for (const by of ['I', 'D']) { const mine = shots.map((s, i) => [s, i]).filter(([s]) => s.by === by); if (!mine.length || !S[by].length) continue; const both = mine.map(([s, i]) => { const F = S[by].filter(f => f.t > s.t - .55 && f.t < s.t + .4); return [i, [0, 1].map(h => oneStroke(F, s.t, h, camOf(s)))]; }).filter(z => z[1][0] && z[1][1]); if (!both.length) continue;
    // la mano de la pala es la que va más rápida al golpear, golpe tras golpe
    let win = 0, sum = 0; for (const [, [a, b]] of both) { const d = Math.log((b.v + .5) / (a.v + .5)); win += Math.sign(d); sum += d; } const n = both.length, sure = n >= 5 && Math.abs(win) >= .4 * n && Math.abs(sum / n) > .12; // y la que está junto a la bola en el instante del golpe, cuando se conoce
    let cer = 0, nc = 0; for (const [i] of both) { const q = shots[i]; if (!q.bola) continue; const f = S[by].reduce((a, z) => !a || Math.abs(z.t - q.t) < Math.abs(a.t - q.t) ? z : a, null); if (!f || Math.abs(f.t - q.t) > .05 || f.l[7][2] < .3 || f.l[8][2] < .3) continue; const c = camOf(q), d = [0, 1].map(k => { const p = c(f.t, f.l[7 + k]); return p ? Math.hypot(p[0] - q.bola[0], p[1] - q.bola[1]) : 1e9; }); nc++; cer += Math.sign(d[0] - d[1]); }
    const junto = nc >= 5 && Math.abs(cer) >= .4 * nc, h = fixed[by] ?? (junto && !sure ? +(cer > 0) : +(sum > 0)); brazo[by] = { h, sure: fixed[by] != null || sure || junto, n };
    for (const [i, z] of both) { const g = z[h]; if (g.vis < .3) { out[i] = { poco: true }; continue; } g.lado = g.giro == null || g.v < 2.5 ? null : g.giro < -.25 ? 'D' : g.giro > .25 ? 'R' : null; out[i] = g; } }
  return { brazo, out };
}
if (typeof module !== 'undefined') module.exports = { gestures, oneStroke, gMed, gQ };
