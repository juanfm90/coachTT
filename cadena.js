/* Une los golpes seguidos: la bola que llega y la que sale coinciden en el sitio y el instante del golpe (o del panel).
   Si hay sonido, además se sabe con milésimas cuándo sonó la pala, la mesa y el panel. Así la velocidad no depende solo de 3 o 4 imágenes. */
function clockSync(S, at, cam, on, fr, fps) {      // desfase entre imagen y sonido: el que hace coincidir los botes vistos con los golpes de sonido
  const B = S.filter(h => h.post && h.pre); if (!on || on.length < 8 || B.length < 8) return null; const T = on.map(o => fr(o[0])), C = cam.C, far = p => Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2]) / 343 * fps, w = .008 * fps, sc = [];
  const tb = B.map(h => h.tb + far([h.s[0], h.s[1], BR])); let j;
  for (let o = -.16; o <= .16; o += .003) { let s = 0; for (const t of tb) { let d = 1e9; for (const q of T) { const e = Math.abs(q - t - o * fps); if (e < d) d = e; } s += Math.exp(-((d / w) ** 2)); } sc.push([s / tb.length, o]); }
  const b = sc.reduce((a, q) => q[0] > a[0] ? q : a), md = sc.map(q => q[0]).sort((x, y) => x - y)[sc.length >> 1]; if (b[0] < .4 || b[0] < 2 * md) return null; return { off: b[1] * fps, score: b[0], T, far, n: tb.length };
}
function bandSolve(A, b, n, w) {               // sistema simétrico en banda, por Cholesky. A[i][k] = A(i, i-k)
  const L = Array.from({ length: n }, () => new Float64Array(w + 1)), y = new Float64Array(n); for (let i = 0; i < n; i++) for (let k = Math.min(i, w); k >= 0; k--) { const j = i - k; let s = A[i][k]; for (let m = Math.max(0, i - w, j - w); m < j; m++) s -= L[i][i - m] * L[j][j - m]; if (k) L[i][k] = s / L[j][0]; else { if (!(s > 0)) return null; L[i][0] = Math.sqrt(s); } }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let m = Math.max(0, i - w); m < i; m++) s -= L[i][i - m] * y[m]; y[i] = s / L[i][0]; } for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let m = i + 1; m <= Math.min(n - 1, i + w); m++) s -= L[m][m - i] * y[m]; y[i] = s / L[i][0]; } return y;
}
function chainFit(S, at, res, cam, fps, on, fr, solo) {
  const ck = clockSync(S, at, cam, on, fr, fps), px = p => proj(cam.P, p), G = []; let g = null;
  for (const h of S) { h.hit = h.end = undefined; const p = g && g[g.length - 1]; if (p && p.dir !== h.dir && p.post && !p.out && !h.out && h.post && h.tb - p.tb < fps * 1.25) g.push(h); else G.push(g = [h]); }
  const rmsOf = h => Math.sqrt(h.P.reduce((z, c) => { const q = px(at(h.s, c.t)); return z + (q[0] - c.x) ** 2 + (q[1] - c.y) ** 2; }, 0) / h.P.length);
  const heard = (a, b, near, pos) => { if (!ck) return null; let best = null; ck.T.forEach((q, i) => { const t = q - ck.off - ck.far(pos); if (t < a || t > b) return; const s = on[i][1] - Math.abs(t - near) / fps / .035; if (Math.abs(t - near) < .1 * fps && (!best || s > best.s)) best = { s, t }; }); return best && best.s > -.5 ? best.t : null; };
  for (const g of G) { if (g.length < 2 && !ck) continue;
    const bn = g.map(h => { if (!ck || !h.post) return null; const t = heard(h.tb - .024 * fps, h.tb + .024 * fps, h.tb, [h.s[0], h.s[1], BR]); return t; });
    let K = []; for (let i = 0; i + 1 < g.length; i++) { const p = g[i], n = g[i + 1], a = p.tb + .03 * fps, b = Math.min(n.a + .5, n.tb - .05 * fps); let m = null; for (let t = Math.max(a, p.b - .5); t <= b + 1e-6; t += .25) { const u = at(p.s, t), v = at(n.s, t), d = Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); if (!m || d < m.d) m = { d, t, q: v }; } if (!m || m.d > 1.6) { K.push(null); continue; } const s = heard(a, b + .5, m.t, m.q); K.push({ t: s ?? m.t, t0: s ?? m.t, snd: s != null }); }
    const keep = g.map(h => h.s.slice()), r0 = g.map(rmsOf), N = g.length;
    const run = () => {
      const idx = [], par = []; for (let i = 0; i < N; i++) { idx.push(par.length); par.push(...g[i].s); if (K[i]) { K[i].i = par.length; par.push(K[i].t); } } const n = par.length, W = 19, fr1 = g.map(h => res(h.P, 0, solo && (h.dir > 0) === (solo === 'I') ? 5 : 2, solo && (h.dir > 0) === (solo === 'I') ? 8 : 5));
      const own = (i, x) => { const s = x.slice(idx[i], idx[i] + 9), o = fr1[i](s); if (bn[i] != null) o.push((s[2] - bn[i]) / (.005 * fps)); return o; };
      const link = (i, x) => { const k = K[i], t = x[k.i], u = at(x.slice(idx[i], idx[i] + 9), t), v = at(x.slice(idx[i + 1], idx[i + 1] + 9), t), o = [0, 1, 2].map(c => (u[c] - v[c]) / .06), d = Math.hypot(...o), w = d > 3 ? Math.sqrt(3 / d) : 1; return [...o.map(z => z * w), (t - k.t0) / (k.snd ? .004 * fps : 3)]; };
      const parts = []; for (let i = 0; i < N; i++) { parts.push({ f: x => own(i, x), v: Array.from({ length: 9 }, (_, j) => idx[i] + j) }); if (K[i]) parts.push({ f: x => link(i, x), v: [...Array.from({ length: 9 }, (_, j) => idx[i] + j), K[i].i, ...Array.from({ length: 9 }, (_, j) => idx[i + 1] + j)] }); }
      let x = par, R = parts.map(p => p.f(x)), E = R.reduce((s, r) => s + r.reduce((a, v) => a + v * v, 0), 0), la = 1e-3;
      for (let it = 0; it < 25; it++) { const A = Array.from({ length: n }, () => new Float64Array(W + 1)), b = new Float64Array(n);
        parts.forEach((p, q) => { const r = R[q], J = p.v.map(k => { const h = 1e-5 * Math.max(1, Math.abs(x[k])), y = x.slice(); y[k] += h; return p.f(y).map((v, j) => (v - r[j]) / h); }); p.v.forEach((k, a) => { let s = 0; for (let j = 0; j < r.length; j++) s -= J[a][j] * r[j]; b[k] += s; for (let c = 0; c <= a; c++) { let z = 0; for (let j = 0; j < r.length; j++) z += J[a][j] * J[c][j]; A[k][k - p.v[c]] += z; } }); });
        let ok = false; for (let z = 0; z < 8; z++) { const M = A.map(r => { const q = r.slice(); q[0] = q[0] * (1 + la) + 1e-9; return q; }), d = bandSolve(M, b, n, W); if (d) { const y = x.map((v, i) => v + d[i]), Q = parts.map(p => p.f(y)), e = Q.reduce((s, r) => s + r.reduce((a, v) => a + v * v, 0), 0); if (e < E) { ok = e < E * (1 - 1e-5); x = y; R = Q; E = e; la /= 5; break; } } la *= 6; } if (!ok) break; }
      for (let i = 0; i < N; i++) { g[i].s = x.slice(idx[i], idx[i] + 9); if (K[i]) K[i].t = x[K[i].i]; } };
    for (let pass = 0; pass < 5; pass++) { run(); let bad = false; for (let i = 0; i < N; i++) { const r = rmsOf(g[i]); if (r > Math.max(r0[i] * 1.5, r0[i] + .9)) { const c = [i - 1, i].filter(k => K[k]).map(k => { const u = at(g[k].s, K[k].t), v = at(g[k + 1].s, K[k].t); return [Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]), k]; }).sort((a, b) => b[0] - a[0])[0]; if (c) { K[c[1]] = null; bad = true; } else if (bn[i] != null) { bn[i] = null; bad = true; } } } if (!bad) for (let i = 0; i < N; i++) if (K[i]) { const u = at(g[i].s, K[i].t), v = at(g[i + 1].s, K[i].t), wall = solo && (g[i].dir > 0) === (solo === 'I') && Math.min(Math.abs(v[0] - g[i].dir * .1 - (g[i].dir > 0 ? TL : 0))) > .6; if (wall || Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) > .25) { K[i] = null; bad = true; } }      // no casan: algo pasó en medio (red, canto…)
      if (!bad) break; g.forEach((h, i) => h.s = keep[i].slice()); }
    g.forEach((h, i) => { h.tb = h.s[2]; h.rms = rmsOf(h); if (K[i]) { const u = at(h.s, K[i].t), v = at(g[i + 1].s, K[i].t), d = Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); if (d < .25) { h.end = K[i].t; g[i + 1].hit = K[i].t; } } });
  }
  // primer golpe de una serie: no hay bola anterior con la que casar, pero se oye la pala
  if (ck) for (const h of S) if (h.hit === undefined && h.post) { let b = null; const e = h.dir > 0 ? 0 : TL; ck.T.forEach((q, i) => { const t = q - ck.off - ck.far([e, TW / 2, .3]); if (t > h.a + .5 || t < h.tb - .5 * fps || t > h.tb - .12 * fps) return; const u = at(h.s, t), x = (u[0] - e) * h.dir; if (x < -1.3 || x > .25 || u[2] < -.35 || u[2] > 1.3) return; if (!b || on[i][1] > b[1]) b = [t, on[i][1]]; }); if (b && b[1] > 2) h.hit = b[0]; }
  return ck;
}
