// Visión: encuentra la bola en cada fotograma, enlaza su trayectoria y la convierte en botes, golpes y velocidades reales.

/* ---------- 1. Candidatas a bola: manchas pequeñas más claras que justo antes y justo después ---------- */
function BallFinder(W, H, o = {}) {
  const thr = o.thr || 16, N = W * H, lab = new Int32Array(N), stack = new Int32Array(N), lab2 = o.core ? new Int32Array(N) : null; let stamp = 0, stamp2 = 0;
  const minA = o.minA || 4, maxA = o.maxA || 900, keep = o.keep || 40;
  return function find(prev, cur, next, rgba) {
    const out = []; stamp++;
    const d = i => { const c = cur[i], a = c - prev[i], b = c - next[i]; return a < b ? a : b; };
    for (let y = 1; y < H - 1; y++) for (let i = y * W + 1, e = i + W - 2; i < e; i++) {
      if (cur[i] - prev[i] < thr || cur[i] - next[i] < thr || lab[i] === stamp) continue;
      let sp = 0, n = 0, sx = 0, sy = 0, sw = 0, x0 = W, x1 = 0, y0 = H, y1 = 0, pk = i, pw = 0, sxx = 0, syy = 0, sxy = 0; stack[sp++] = i; lab[i] = stamp;
      while (sp) {
        const j = stack[--sp], w = d(j), x = j % W, yy = (j / W) | 0; n++; if (w > pw) { pw = w; pk = j; } sw += w; sx += w * x; sy += w * yy; sxx += w * x * x; syy += w * yy * yy; sxy += w * x * yy;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
        if (n > 4000) continue;
        for (const k of [j - 1, j + 1, j - W, j + W, j - W - 1, j - W + 1, j + W - 1, j + W + 1]) if (k >= 0 && k < N && lab[k] !== stamp && cur[k] - prev[k] >= thr * .6 && cur[k] - next[k] >= thr * .6) { lab[k] = stamp; stack[sp++] = k; }
      }
      if (o.core && n > 30) {                      // la bola pegada a la mano sale como una sola mancha: se separa lo más claro
        for (const corte of [.6, .8]) { const lim = corte * pw, dentro = [pk]; let m = 0, a = 0, X = 0, Y = 0, XX = 0, YY = 0, XY = 0; lab2[pk] = ++stamp2; while (dentro.length && m < 600) { const j = dentro.pop(), w = d(j), x = j % W, y3 = (j / W) | 0; m++; a += w; X += w * x; Y += w * y3; XX += w * x * x; YY += w * y3 * y3; XY += w * x * y3; for (const k of [j - 1, j + 1, j - W, j + W]) if (k > W && k < N - W && lab2[k] !== stamp2 && d(k) >= lim) { lab2[k] = stamp2; dentro.push(k); } }
        if (m >= minA && m < .75 * n && m < 600) { const cx = X / a, cy = Y / a, A = XX / a - cx * cx + .08, B = YY / a - cy * cy + .08, C = XY / a - cx * cy, T = Math.sqrt((A - B) ** 2 / 4 + C * C), l1 = (A + B) / 2 + T, l2 = Math.max(.08, (A + B) / 2 - T); if (m / (Math.PI * 4 * Math.sqrt(l1 * l2)) > .5) { const v = rgba ? ballness(rgba, pk, W) : 1; out.push({ x: cx, y: cy, n: m, w: a / m, long: 4 * Math.sqrt(l1), wide: 4 * Math.sqrt(l2), ang: .5 * Math.atan2(2 * C, A - B), c: v, c0: v }); } } } }
      if (n < minA || n > maxA) continue;
      const x = sx / sw, y2 = sy / sw, a = sxx / sw - x * x + .08, b = syy / sw - y2 * y2 + .08, c = sxy / sw - x * y2, t = Math.sqrt((a - b) ** 2 / 4 + c * c), l1 = (a + b) / 2 + t, l2 = Math.max(.08, (a + b) / 2 - t);
      const fill = n / (Math.PI * 4 * Math.sqrt(l1 * l2)); if (fill < .45) continue;            // manchas deshilachadas, no
      const ang = .5 * Math.atan2(2 * c, a - b), long = 4 * Math.sqrt(l1), wide = 4 * Math.sqrt(l2); const c0 = rgba ? ballness(rgba, pk, W) : 1; let col = c0; if (col < .8 && long > 1.6 * wide) col = Math.max(col, .8 * unmix(rgba, x, y2, ang, wide, W, H));
      out.push({ x, y: y2, n, w: sw / n, long, wide, ang, c: col, c0 });
    }
    const m = q => q.w * Math.min(q.n, 40); out.sort((p, q) => q.c0 * m(q) - p.c0 * m(p)); const more = out.slice(keep).filter(q => q.c > .45).sort((p, q) => q.c * m(q) - p.c * m(p)).slice(0, keep * 2); return [...out.slice(0, keep), ...more];      // las de siempre y, detrás, las estelas que solo se reconocen descontando el fondo
  };
}

function ballness(a, i, W) {                  // 1 si el punto más claro de la mancha es blanco o naranja de bola; baja con otros colores
  let r = 0, g = 0, b = 0; for (let k of [i, i - 1, i + 1, i - W, i + W]) { if (k < 0 || 4 * k + 2 >= a.length) k = i; r += a[4 * k]; g += a[4 * k + 1]; b += a[4 * k + 2]; } r /= 5; g /= 5; b /= 5; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = (mx - mn) / (mx + 1), white = Math.max(0, Math.min(1, (.5 - s) / .22)) * Math.max(0, Math.min(1, (mx - 70) / 60));
  const h = mx === r && mx > mn ? 60 * (g - b) / (mx - mn) : 999, orange = h > 14 && h < 44 && s > .45 && mx > 170 ? .9 : 0; return Math.max(.05, white, orange);
}

const ballTone = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = (mx - mn) / (mx + 1), h = mx === r && mx > mn ? 60 * (g - b) / (mx - mn) : 999; return Math.max(Math.max(0, Math.min(1, (.5 - s) / .22)) * Math.max(0, Math.min(1, (mx - 70) / 60)), h > 14 && h < 44 && s > .45 && mx > 170 ? .9 : 0); };
/* Una bola rápida deja una estela medio transparente que toma el color de lo que hay detrás (mesa, suelo). Se mira el fondo a los dos lados
   de la estela, se descuenta y se pregunta si lo que queda encima es de color de bola. */
function unmix(a, x, y, ang, wide, W, H) {
  const px = (u, v) => { const i = 4 * (Math.max(0, Math.min(H - 1, Math.round(v))) * W + Math.max(0, Math.min(W - 1, Math.round(u)))); return [a[i], a[i + 1], a[i + 2]]; }, ux = Math.cos(ang), uy = Math.sin(ang), avg = l => [0, 1, 2].map(k => l.reduce((s, q) => s + q[k], 0) / l.length), T = [-3, -1.5, 0, 1.5, 3], o = wide * .9 + 2;
  const f = avg(T.map(t => px(x + ux * t, y + uy * t))), s1 = avg(T.map(t => px(x + ux * t - uy * o, y + uy * t + ux * o))), s2 = avg(T.map(t => px(x + ux * t + uy * o, y + uy * t - ux * o))); let best = 0;
  for (const b of [[0, 1, 2].map(k => (s1[k] + s2[k]) / 2), s1, s2]) { const d = [0, 1, 2].map(k => f[k] - b[k]); if (d[0] + d[1] + d[2] < 18 || Math.min(...d) < -12) continue;
    // en vídeos comprimidos el color se guarda con la mitad de detalle: una estela fina conserva su brillo, pero se tiñe del color del fondo
    const sb = b[0] + b[1] + b[2] + 20, sf = f[0] + f[1] + f[2] + 20; if (Math.abs(b[0] / sb - f[0] / sf) < .07 && Math.abs(b[2] / sb - f[2] / sf) < .1 && sf > sb * 1.18 && d[0] + d[1] + d[2] > 45) best = Math.max(best, .75); for (const al of [.18, .25, .35, .5, .7]) { const q = [0, 1, 2].map(k => b[k] + d[k] / al); if (Math.max(...q) > 285) continue; best = Math.max(best, ballTone(...q.map(v => Math.max(0, Math.min(255, v))))); } }
  return best;
}

/* ---------- 2. Enlace: arcos suaves, casi parabólicos ---------- */
function predict(tr, t, lo) {                      // ajuste cuadrático a los últimos puntos
  const p = tr.pts.slice(-6), n = p.length; if (n < 3) { const a = p[0], b = p[n - 1], u = (t - b.t) / (b.t - a.t); return [b.x + (b.x - a.x) * u, b.y + (b.y - a.y) * u]; }
  const q = lo ? n >= 3 : n > 4; return [fit(p, 'x', t, q), fit(p, 'y', t, q)];
}
function fit(p, k, t, quad) {
  const T = p[p.length - 1].t; let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, a = 0, b = 0, c = 0;
  for (const q of p) { const u = q.t - T, v = q[k], u2 = u * u; s0++; s1 += u; s2 += u2; s3 += u2 * u; s4 += u2 * u2; a += v; b += v * u; c += v * u2; }
  const u = t - T;
  if (!quad) { const D = s0 * s2 - s1 * s1; return (a * s2 - b * s1) / D + (s0 * b - s1 * a) / D * u; }
  const D = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
  const A = (a * (s2 * s4 - s3 * s3) - s1 * (b * s4 - s3 * c) + s2 * (b * s3 - s2 * c)) / D, B = (s0 * (b * s4 - c * s3) - a * (s1 * s4 - s3 * s2) + s2 * (s1 * c - b * s2)) / D, C = (s0 * (s2 * c - s3 * b) - s1 * (s1 * c - b * s2) + a * (s1 * s3 - s2 * s2)) / D;
  return A + B * u + C * u * u;
}
const pt = (t, q) => ({ t, x: q.x, y: q.y, n: q.n, w: q.w, long: q.long, wide: q.wide, ang: q.ang, c: q.c, s: q.s });      // sin copiar de más: hay millones
function linkTracks(frames, o) {               // frames[t] = candidatas; o.ppm = píxeles por metro; o.fps
  const vmax = 38 * o.ppm / o.fps, vmin = .5 * o.ppm / o.fps, miss = Math.max(2, Math.round(o.fps * .035)), live = [], done = [];
  for (let t = 0; t < frames.length; t++) {
    const c = frames[t] || [], used = new Set();
    live.sort((a, b) => b.q - a.q);
    for (const tr of live) {
      const l = tr.pts[tr.pts.length - 1], [px, py] = predict(tr, t, o.fps < 90), gap = t - l.t, v = tr.v, R = Math.max(2.5, .02 * o.ppm, (tr.pts.length < 4 ? .35 : .22) * v * gap); let best = null, bd = R;
      for (let i = 0; i < c.length; i++) { const q = c[i], dx = q.x - px, dy = q.y - py; if (dx >= bd || dx <= -bd || dy >= bd || dy <= -bd) continue; const e = Math.sqrt(dx * dx + dy * dy) * (1 + .4 * Math.abs(Math.log(q.n / tr.n))); if (e < bd) { bd = e; best = i; } }
      if (best === null) continue; const q = c[best]; if (tr.pts.length > 3) used.add(best);
      tr.err += bd; tr.v = .6 * v + .4 * Math.hypot(q.x - l.x, q.y - l.y) / gap; tr.n = .8 * tr.n + .2 * q.n; tr.pts.push(pt(t, q)); tr.q += (q.s ?? 1) - .3 * bd / R;
    }
    for (let i = live.length; i--;) if (t - live[i].pts[live[i].pts.length - 1].t > miss) done.push(...live.splice(i, 1));
    const pv = frames[t - 1] || [];
    for (let i = 0; i < c.length; i++) if (!used.has(i)) for (let j = 0; j < pv.length; j++) {
      const a = pv[j], b = c[i], dx = a.x - b.x, dy = a.y - b.y, v = Math.sqrt(dx * dx + dy * dy); if (v < vmin || v > vmax || Math.abs(Math.log(a.n / b.n)) > 1.2) continue;
      if (v > 6 && a.ang !== undefined) { const dir = Math.atan2(b.y - a.y, b.x - a.x); let bad = 0; for (const z of [a, b]) if (z.long > 1.7 * z.wide && z.long > 6) { let k = Math.abs(dir - z.ang) % Math.PI; if (k > Math.PI / 2) k = Math.PI - k; if (k > .6) bad++; } if (bad) continue; }        // la estela apunta hacia donde vuela
      if (o.fps < 45 && v > 60 && Math.max(a.long / a.wide, b.long / b.wide) < 1.25) continue;                                  // tan rápida y sin estela: no es la misma mancha
      live.push({ pts: [pt(t - 1, a), pt(t, b)], v, n: b.n, err: 0, q: ((a.s ?? 1) + (b.s ?? 1)) / 2 });
    }
    if (live.length > 500) { live.sort((a, b) => b.q - a.q); live.length = 500; }
  }
  done.push(...live);
  const minN = Math.max(3, Math.round(o.fps * .05));
  return done.filter(tr => tr.pts.length >= minN).map(tr => {
    const p = tr.pts, n = p.length; tr.t0 = p[0].t; tr.t1 = p[n - 1].t; tr.path = Math.hypot(p[n - 1].x - p[0].x, p[n - 1].y - p[0].y); tr.dens = n / (tr.t1 - tr.t0 + 1); tr.err /= n;
    let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); tr.straight = tr.path / (len + .01); return tr;
  }).filter(tr => tr.path > .12 * o.ppm && tr.dens > .5 && tr.straight > .22);
}
function pickTracks(tracks, near, o) {         // una sola bola: se elige la cadena de arcos con más peso
  const T = tracks.map(tr => { const f = tr.pts.reduce((s, p) => s + near(p.x, p.y), 0) / tr.pts.length, sp = tr.path / (tr.t1 - tr.t0 + 1) * o.fps / o.ppm; return Object.assign(tr, { near: f, speed: sp, score: tr.pts.length * tr.dens * f * Math.min(1, sp / 2.2) * (o.phys ? o.phys(tr) : 1) * (tr.pts.length < 4 ? .4 : 1) }); }).filter(tr => tr.score > o.fps * .012 && tr.score / tr.pts.length > (o.minQ || 0) * (tr.pts.length < 4 ? .55 : 1)).sort((a, b) => a.t1 - b.t1);
  const best = [], top = []; T.forEach((tr, i) => { best[i] = tr.score; tr.back = -1; for (let j = i - 1; j >= 0; j--) { const q = T[j]; if (q.t1 >= tr.t0 + Math.min(3, Math.max(1, Math.round(o.fps * .025))) || (q.t1 >= tr.t0 && Math.min(tr.pts.length, q.pts.length) < 4)) continue; const g = tr.t0 - q.t1, d = Math.hypot(tr.pts[0].x - q.pts[q.pts.length - 1].x, tr.pts[0].y - q.pts[q.pts.length - 1].y), ok = d < (g + 2) * 20 * o.ppm / o.fps + .15 * o.ppm; const v = best[j] + tr.score + (g < o.fps * .2 ? ok ? o.fps * .03 * (Math.min(tr.pts.length, q.pts.length) > 3) : -o.fps * .12 : 0) + (g <= 2 && g >= 0 && Math.max(q.pts.length, tr.pts.length) > 4 && d < 1.6 * (tr.v + q.v) / 2 * Math.max(1, g) + 3 ? tr.pts.length * .5 : 0); if (v > best[i]) { best[i] = v; tr.back = j; } if (g > o.fps * 1.5) { const k = top[j], w = best[k] + tr.score; if (w > best[i]) { best[i] = w; tr.back = k; } break; } } top[i] = i && best[top[i - 1]] >= best[i] ? top[i - 1] : i; });
  let i = best.indexOf(Math.max(...best)); const out = []; while (i >= 0 && T[i]) { out.unshift(T[i]); i = T[i].back; } return out;
}
if (typeof module !== 'undefined') module.exports = { BallFinder, linkTracks, pickTracks, fit, predict };
