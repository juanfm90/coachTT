// Geometría: localiza la mesa, deduce la cámara y pasa de píxeles a metros. Mesa: X 0..2,74 (largo), Y 0..1,525 (ancho), Z altura.
const TL = 2.74, TW = 1.525, BR = .02, BUENA = -14.5;

/* ---------- Mesa por color y bordes rectos ---------- */
function findTable(rgba, W, H, deep = 2) {        // deep: 0 solo mesas azules o verdes, 2 cualquier color si hace falta, 1 siempre todo
  const N = W * H, cls = new Uint8Array(N), lum = new Uint8Array(N), gray = grayOf(rgba), otras = []; let best = null; const seen = [];
  const attempt = (q, share, reg) => { if (!q || seen.some(z => z.every((p, i) => Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) < W * .006))) return; seen.push(q);
    const fina = Math.min(Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) + Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1]), Math.hypot(q[1][0] - q[2][0], q[1][1] - q[2][1]) + Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1])) < W * .16;      // casi de canto: pegarse a las líneas puede saltar de un lado al otro
    for (const Q of fina ? [snapEdges(gray, q, W, H), q] : [snapEdges(gray, q, W, H)]) { if (Q.some(p => !isFinite(p[0] + p[1]))) continue;
    const cam = camera(Q, W, H, gray); if (!cam) continue; const v = tableLook(cam, gray, W, H); cam.look = v; if (reg && fina) { const c = cam.quad, xs = c.map(p => p[0]), ys = c.map(p => p[1]); let I2 = 0, U = 0; for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 6); y < Math.min(H, Math.max(...ys) + 6); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 6); x < Math.min(W, Math.max(...xs) + 6); x += 3) { const s = inside(c, x, y), t = reg.id[y * W + x] === reg.k; if (s && t) I2++; if (s || t) U++; } const iou = I2 / Math.max(1, U); if (iou < .6) continue; cam.rank += (1 - iou) * 8; } cam.rank -= 5 * v.edge + 7 * v.mid - 3 * Math.min(2, share < .02 ? (.02 - share) * 100 : 0); const d = Math.hypot(cam.C[0] - TL / 2, cam.C[1] - TW / 2, cam.C[2]); cam.rank += Math.max(0, d - 14) * .4 + Math.max(0, cam.C[2] - 6) + (cam.f > 3.5 ? 2 : 0);
    // por dentro una mesa es toda del mismo color; una valla con letreros, el suelo y la gente que quedan entre cuatro rayas, no
    cam.rank += tela(cam, rgba, W, H);
    otras.push({ quad: cam.quad, cam });
    if (!best || cam.rank < best.cam.rank) best = { quad: cam.quad, cam, iou: q.score }; } };
  for (let i = 0; i < N; i++) {
    const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (mx < 28 || d < 14 || d / mx < .2) continue;
    let h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
    lum[i] = mx; if (h >= 195 && h <= 268) cls[i] = 1; else if (h >= 120 && h < 195) cls[i] = 2;
  }
  for (const c of [1, 2]) {
    const m = morph(morph(cls.map(v => v === c ? 1 : 0), W, H, 3, 1), W, H, 5, 0);      // cierra líneas blancas y quita flecos
    for (const reg of regions(m, W, H).slice(0, 4)) if (reg.n > N * .008) attempt(fitQuad(reg, W, H), reg.n / N);
  }
  // vallas, camisetas o paredes del mismo color que la mesa: suelen ser más oscuras, así que se separa por claridad
  if (!best || !sureTable(best.cam)) for (const c of [1, 2]) { const hist = new Uint32Array(256); let tot = 0; for (let i = 0; i < N; i++) if (cls[i] === c) { hist[lum[i]]++; tot++; } if (tot < N * .01) continue;
    let ant = tot; for (const v of [80, 110, 140, 170, 200, 225]) { let s = 0; for (let k = v; k < 256; k++) s += hist[k]; if (s > ant * .93 || s < N * .004) continue; ant = s; const m = new Uint8Array(N); for (let i = 0; i < N; i++) if (cls[i] === c && lum[i] >= v) m[i] = 1; for (const reg of regions(morph(morph(m, W, H, 2, 1), W, H, 3, 0), W, H).slice(0, 4)) if (reg.n > N * .004 && reg.n < N * .3) { attempt(fitQuad(reg, W, H), Math.max(.012, reg.n / N)); attempt(deCanto(reg, W, H), Math.max(.012, reg.n / N), reg); } } }
  // con brillos, la mesa puede verse casi gris y el color no sirve: se buscan sus líneas blancas
  if (!best || !sureTable(best.cam) || best.cam.rank > BUENA) for (const q of porLineas(gray, W, H)) attempt(q, .03);
  const sale = () => { if (!best) return null; const b = polish(best, gray, W, H); b.otras = otras.filter(z => z.cam !== b.cam && z.cam.rank < b.cam.rank + 9).sort((p, q) => p.cam.rank - q.cam.rank).slice(0, 4).map(z => polish(z, gray, W, H)); return b; };
  if (deep === 0 || deep === 2 && best && sureTable(best.cam)) return sale();
  /* mesas de cualquier otro color: grupos de color de la propia imagen, a media resolución */
  const w = W >> 1, h = H >> 1, n = w * h, F = new Float32Array(n * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0; for (const o of [0, 1, W, W + 1]) { const j = 4 * (2 * y * W + 2 * x + o); r += rgba[j]; g += rgba[j + 1]; b += rgba[j + 2]; } r /= 4; g /= 4; b /= 4; const k = 3 * (y * w + x), l = .3 * r + .59 * g + .11 * b, s = 90 / (l + 40); F[k] = l * .4; F[k + 1] = (b - l) * s; F[k + 2] = (r - l) * s; }
  const K = 12, S = []; for (let i = 0; i < n; i += 23) S.push(3 * i); let cen = Array.from({ length: K }, (_, k) => { const j = S[Math.floor((k + .5) * S.length / K)]; return [F[j], F[j + 1], F[j + 2]]; });
  const D2 = (j, c) => (F[j] - c[0]) ** 2 + (F[j + 1] - c[1]) ** 2 + (F[j + 2] - c[2]) ** 2;
  for (let it = 0; it < 12; it++) { const a = cen.map(() => [0, 0, 0, 0]); for (const j of S) { let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const d = D2(j, cen[k]); if (d < bd) { bd = d; b = k; } } a[b][0] += F[j]; a[b][1] += F[j + 1]; a[b][2] += F[j + 2]; a[b][3]++; } cen = a.map((v, k) => v[3] ? v.slice(0, 3).map(x => x / v[3]) : cen[k]); }
  for (const c of cen) for (const T of [9, 15, 23]) { const m0 = new Uint8Array(n); let c0 = 0; for (let i = 0; i < n; i++) if (D2(3 * i, c) < T * T) { m0[i] = 1; c0++; } if (c0 < n * .012 || c0 > n * .6) continue;
    const m = morph(morph(m0, w, h, 2, 1), w, h, 3, 0); for (const reg of regions(m, w, h).slice(0, 3)) { if (reg.n < n * .012 || reg.n > n * .45) continue; const q = fitQuad(reg, w, h); if (q) attempt(Object.assign(q.map(p => [p[0] * 2 + .5, p[1] * 2 + .5]), { score: q.score }), reg.n / n); } }
  if (best && !sureTable(best.cam)) for (const q of [best.quad]) { const h = homography([[0, 0], [1, 0], [1, 1], [0, 1]], q); if (h) for (const [a, b, c, d] of [[0, 0, 2, 1], [-1, 0, 1, 1], [0, 0, 1, 2], [0, -1, 1, 1]]) { const z = [[a, b], [c, b], [c, d], [a, d]]; if (z.some(([x, y]) => h[6] * x + h[7] * y + 1 < .05)) continue; const e = z.map(([x, y]) => apply(h, x, y)); if (e.every(p => p[0] > -W * .5 && p[0] < W * 1.5 && p[1] > -H * .3 && p[1] < H * 1.4)) attempt(Object.assign(e, { score: .8 }), .1); } }      // quizá solo era media mesa
  return sale();
}
function porLineas(g, W, H) {                 // cuadriláteros formados por líneas blancas finas
  const K = W / 960, m = new Uint8Array(W * H), P = [], n4 = Math.max(3, Math.round(4 * K)), n7 = Math.round(8 * K); for (let y = n7; y < H - n7; y++) for (let x = n7; x < W - n7; x++) { const i = y * W + x, v = g[i]; let ok = false; for (const d of [n4, n7]) if (v - Math.max(g[i - d], g[i + d]) > 9 || v - Math.max(g[i - d * W], g[i + d * W]) > 9) { ok = true; break; } if (ok) { P.push([x, y]); for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) m[i + u * W + w] = 1; } }
  if (P.length < 200) return []; const nT = 180, D = Math.hypot(W, H) | 0, cs = Array.from({ length: nT }, (_, a) => [Math.cos(a * Math.PI / nT), Math.sin(a * Math.PI / nT)]), L = []; let left = P.length > 30000 ? P.filter((_, i) => i % 2) : P; const min = .045 * W * (left === P ? 1 : .5);
  for (let it = 0; it < 26; it++) { const acc = new Uint16Array(nT * (D + 2)); let bi = 0; for (const [x, y] of left) for (let a = 0; a < nT; a++) { const j = a * (D + 2) + ((x * cs[a][0] + y * cs[a][1] + D) >> 1); if (++acc[j] > acc[bi]) bi = j; } if (acc[bi] < min) break;
    const a = (bi / (D + 2)) | 0; let l = [cs[a][0], cs[a][1], -((bi % (D + 2)) * 2 + 1 - D)]; for (let z = 0; z < 2; z++) { const I = left.filter(([x, y]) => Math.abs(l[0] * x + l[1] * y + l[2]) < 4 - z); if (I.length < 12) break; const mx = I.reduce((s, p) => s + p[0], 0) / I.length, my = I.reduce((s, p) => s + p[1], 0) / I.length; let xx = 0, yy = 0, xy = 0; for (const p of I) { xx += (p[0] - mx) ** 2; yy += (p[1] - my) ** 2; xy += (p[0] - mx) * (p[1] - my); } const th = .5 * Math.atan2(2 * xy, xx - yy); l = [-Math.sin(th), Math.cos(th), Math.sin(th) * mx - Math.cos(th) * my]; }
    L.push(l); const n0 = left.length; left = left.filter(([x, y]) => Math.abs(l[0] * x + l[1] * y + l[2]) >= 3.5); if (left.length === n0) break; }
  const X = (a, b) => { const d = a[0] * b[1] - a[1] * b[0]; return Math.abs(d) < .03 ? null : [(a[1] * b[2] - b[1] * a[2]) / d, (b[0] * a[2] - a[0] * b[2]) / d]; }, n = L.length, C = L.map((a, i) => L.map((b, j) => i === j ? null : X(a, b))), ap = {}, apoyo = (i, j, k) => { const c = i * 1e4 + Math.min(j, k) * 100 + Math.max(j, k); if (ap[c] != null) return ap[c]; const a = C[i][j], b = C[i][k], q = Math.hypot(b[0] - a[0], b[1] - a[1]); if (q < .05 * W) return ap[c] = 0; let s = 0, t = 0; for (let u = 1; u < 32; u++) { const x = Math.round(a[0] + (b[0] - a[0]) * u / 32), y = Math.round(a[1] + (b[1] - a[1]) * u / 32); if (x < 9 || y < 9 || x > W - 10 || y > H - 10) { t += .35; continue; } t++; if (m[y * W + x]) s++; } return ap[c] = s / Math.max(8, t); }, O = [];
  for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) for (let b = 0; b < n; b++) { if (b === a || b === c || !C[a][b] || !C[b][c]) continue; for (let d = b + 1; d < n; d++) { if (d === a || d === c || !C[c][d] || !C[d][a]) continue; const q = [C[a][b], C[b][c], C[c][d], C[d][a]]; if (q.some(p => p[0] < -W * .3 || p[0] > W * 1.3 || p[1] < -H * .3 || p[1] > H * 1.3) || !convex(q)) continue;
    const s = [apoyo(a, b, d), apoyo(b, a, c), apoyo(c, b, d), apoyo(d, a, c)].sort((p, r) => r - p); if (s[2] < .5 || s[3] < .2) continue; const ar = Math.abs((q[0][0] - q[2][0]) * (q[1][1] - q[3][1]) - (q[1][0] - q[3][0]) * (q[0][1] - q[2][1])) / 2 / W / H; if (ar < .008 || ar > .6) continue; O.push([s[0] + s[1] + s[2] + .5 * s[3] + Math.min(.5, 3 * ar), q]); } }
  const S = []; for (const [v, q] of O.sort((p, r) => r[0] - p[0])) { if (S.length > 27) break; if (!S.some(z => [0, 1, 2, 3].some(o => [1, -1].some(d => z.every((p, i) => { const r = q[(o + d * i + 8) % 4]; return Math.hypot(p[0] - r[0], p[1] - r[1]) < 9 * K; }))))) S.push(Object.assign(q, { score: v / 4 })); } return S; }
function tela(cam, a, W, H) {                  // cuánto desentona el color: por dentro ha de ser liso y, si está casi de canto, distinto justo fuera de cada lado
  const L = [], px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return null; const i = 4 * (y * W + x), l = a[i] + a[i + 1] + a[i + 2] + 30; return [a[i] / l, a[i + 1] / l, l / 3]; }, v = cam.look; for (let p = 1; p < 28; p++) for (let b = 1; b < 12; b++) { if (Math.abs(p - 14) < 2 || b === 6) continue; const z = px(...proj(cam.P, [TL * p / 28, TW * b / 12, 0])); if (z) L.push(z); }
  v.liso = 0; v.fuera = 0; if (L.length < 60) return 23; const m = [0, 1, 2].map(k => { const s = L.map(z => z[k]).sort((p, q) => p - q); return s[s.length >> 1]; }), igual = z => Math.abs(z[0] - m[0]) < .07 && Math.abs(z[1] - m[1]) < .07 && z[2] > m[2] * .62 && z[2] < m[2] * 1.6; v.liso = L.filter(igual).length / L.length; let mal = 34 * Math.max(0, .68 - v.liso);
  if (v.alto < 45) { const Q = WORLD.map(([x, y]) => proj(cam.P, [x, y, 0])), c = [0, 1].map(k => Q.reduce((s, q) => s + q[k], 0) / 4), K = W / 960, F = Q.map((q, i) => { const r = Q[(i + 1) % 4], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; let nx = (r[1] - q[1]) / l, ny = (q[0] - r[0]) / l; if (nx * (c[0] - q[0]) + ny * (c[1] - q[1]) > 0) { nx = -nx; ny = -ny; } let n = 0, d = 0; for (let k = 1; k < 30; k++) { const x = q[0] + (r[0] - q[0]) * k / 30, y = q[1] + (r[1] - q[1]) * k / 30, z = px(x + nx * 7 * K, y + ny * 7 * K); if (z) { n++; if (!igual(z)) d++; } } return n ? d / n : 0; }).sort((p, q) => p - q); v.fuera = F[0]; mal += 9 * Math.max(0, .75 - F[0]) + 4 * Math.max(0, .75 - F[1]); } else v.fuera = 1;
  return mal;
}
/* Mesa casi de canto: las esquinas se mueven hasta que las cuatro rayas encierren justo el color de la mesa, en varias fotos a la vez.
   F = [{ a: imagen, T: de la referencia a esa imagen }] */
function ajustaColor(q, F, W, H) {
  const X = q.map(p => p[0]), Y = q.map(p => p[1]), mx = (Math.max(...X) - Math.min(...X)) * .12 + 8, my = (Math.max(...Y) - Math.min(...Y)) * .5 + 8, P = []; let ref = null;
  for (const { a, T } of F) { const col = (x, y) => { const [u, v] = apply(T, x, y), i0 = Math.round(u), j0 = Math.round(v); if (i0 < 0 || j0 < 0 || i0 >= W || j0 >= H) return null; const i = 4 * (j0 * W + i0), l = a[i] + a[i + 1] + a[i + 2] + 30; return [a[i] / l, a[i + 1] / l, l / 3]; }, L = []; for (let i = 1; i < 30; i++) for (let j = 1; j < 6; j++) { const u = i / 30, v = j / 6, x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v, y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v, c = col(x, y); if (c) L.push(c); } if (L.length < 40) continue;
    const m = [0, 1, 2].map(k => { const s = L.map(z => z[k]).sort((p, r) => p - r); return s[s.length >> 1]; }); for (let y = Math.min(...Y) - my; y < Math.max(...Y) + my; y += 2) for (let x = Math.min(...X) - mx; x < Math.max(...X) + mx; x += 4) { const c = col(x, y); if (!c) continue; const si = Math.abs(c[0] - m[0]) < .06 && Math.abs(c[1] - m[1]) < .06 && c[2] > m[2] * .7 && c[2] < m[2] * 1.45, claro = !si && c[2] > m[2] * 1.15 && Math.abs(c[0] - .33) < .08; if (!claro) P.push([x, y, si]); } }
  if (P.length < 500) return q; const iou = z => { let I = 0, U = 0; for (const [x, y, s] of P) { const d = inside(z, x, y); if (s && d) I++; if (s || d) U++; } return I / U; }; let b = q.map(p => p.slice()), v = iou(b); const v0 = v;
  for (const st of [24, 12, 6, 3, 1.5]) for (let k = 0; k < 6; k++) { let ok = false; for (let i = 0; i < 4; i++) for (const [dx, dy] of [[st, 0], [-st, 0], [0, st / 3], [0, -st / 3], [st, st / 4], [-st, -st / 4], [st, -st / 4], [-st, st / 4]]) { const z = b.map(p => p.slice()); z[i][0] += dx; z[i][1] += dy; if (!convex(z)) continue; const n = iou(z); if (n > v + 1e-4) { v = n; b = z; ok = true; } } if (!ok) break; }
  return v > .7 && v > v0 ? b : q;
}
/* Puntuación de una mesa ya encontrada, vista en otra imagen */
function mesaEn(q, g, a, W, H) { if (q.some(p => p[0] < -W * .4 || p[0] > W * 1.4 || p[1] < -H * .4 || p[1] > H * 1.4)) return null; const cam = camera(q, W, H, g); if (!cam) return null; cam.look = tableLook(cam, g, W, H); return cam.rank - 5 * cam.look.edge - 7 * cam.look.mid - 5 * cam.look.peor + tela(cam, a, W, H); }
const sureTable = c => (c.look.liso ?? 1) > .55 && (c.look.mid > .6 && c.look.edge > .8 && c.net > 30 || c.look.edge > .95 && c.net > 48 && c.look.alto > 12 && (c.look.fuera ?? 1) > .6);      // vista casi de canto no se distingue la línea central, pero la red y los bordes sí
function polish(T, g, W, H) {                  // afina la cámara con todas las líneas blancas y la cinta de la red, no solo con las esquinas
  const K = W / 960, c = T.cam; if (!c.p || c.look.edge < .5 || (c.err < .6 && sureTable(c))) return T; const at = (x, y) => { const i = x | 0, j = y | 0, f = x - i, h = y - j, k = j * W + i; return (g[k] * (1 - f) + g[k + 1] * f) * (1 - h) + (g[k + W] * (1 - f) + g[k + W + 1] * f) * h; };
  const e = .01, LN = [[[0, e, 0], [TL, e, 0], 34], [[0, TW - e, 0], [TL, TW - e, 0], 34], [[e, 0, 0], [e, TW, 0], 24], [[TL - e, 0, 0], [TL - e, TW, 0], 24], [[0, TW / 2, 0], [TL, TW / 2, 0], 34], [[TL / 2, 0, .146], [TL / 2, TW, .146], 20]]; let p = c.p, P = c.P;
  for (const R of [6, 5, 4, 3, 2.5, 2.5]) { const O = [];
    for (const [a, b, n] of LN) { const A = proj(P, a), B = proj(P, b), L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 20) continue; const nx = -(B[1] - A[1]) / L, ny = (B[0] - A[0]) / L; for (let k = 1; k < n; k++) { const q = a.map((v, i) => v + (b[i] - v) * k / n), [x, y] = proj(P, q); if (x < 14 * K || y < 14 * K || x > W - 14 * K || y > H - 14 * K) continue; let bs = 5, bd = null; const V = d => at(x + nx * d * K, y + ny * d * K); for (let d = -R; d <= R; d += .5) { const s = V(d) - Math.max(V(d - 3.5), V(d + 3.5)) - Math.abs(d) * .8; if (s > bs) { bs = s; bd = d; } } if (bd === null) continue; const l = V(bd - .8), m = V(bd), r2 = V(bd + .8), z = l - 2 * m + r2, d = bd + (z < -.5 ? Math.max(-.8, Math.min(.8, .4 * (l - r2) / z)) : 0); O.push([q, x + nx * d * K, y + ny * d * K, nx, ny]); } }
    if (O.length < 40) return T; const fit = p0 => lm(v => { const M = pose(v, W, H); return [...O.map(([q, x, y, nx, ny]) => { const [u, w] = proj(M, q), d = (u - x) * nx + (w - y) * ny, a = Math.abs(d); return a > 1.2 ? Math.sign(d) * Math.sqrt(2.4 * a - 1.44) : d; }), .5 * Math.log(v[6] / .9)]; }, p0, 20); let res = fit(p); if (R === 3) for (const k of [.45, .65, 1.6]) { const v = p.slice(); v[6] *= k; v[5] *= k; v[3] *= 1; v[4] *= 1; const z = fit(v); if (z.e < res.e) res = z; } p = res.p; P = pose(p, W, H); T.fit = Math.sqrt(res.e / O.length); T.obs = O.length; }
  const C = centre(P); if (!(C[2] > .05) || p[6] < .35 || p[6] > 6) return T; const quad = WORLD.map(([x, y]) => proj(P, [x, y, 0])), look = Object.assign(tableLook({ P }, g, W, H), { liso: c.look.liso, fuera: c.look.fuera }), net = netScore(P, g, W, H); if (look.edge + look.mid < c.look.edge + c.look.mid - .3) return T; quad.f = p[6];
  Object.assign(c, { P, p, C, f: p[6], quad, look, net, err: T.fit, H: homography(WORLD, quad), Hi: homography(quad, WORLD), rank: -net / 9 - 5 * look.edge - 7 * look.mid + 2 * T.fit }); T.quad = quad; return T;
}
function tableLook(cam, g, W, H) {             // ¿hay líneas blancas donde una mesa las lleva? bordes y línea central
  const K = W / 960, at = (x, y) => g[Math.round(y) * W + Math.round(x)], line = (a, b, skip) => { const [x0, y0] = proj(cam.P, a), [x1, y1] = proj(cam.P, b), L = Math.hypot(x1 - x0, y1 - y0); if (L < 12) return 0; const nx = -(y1 - y0) / L, ny = (x1 - x0) / L; let ok = 0, n = 0; for (let k = 1; k < 40; k++) { if (skip && Math.abs(k - 20) < 3) continue; n++; const [x, y] = proj(cam.P, a.map((v, i) => v + (b[i] - v) * k / 40)); if (x < 9 || y < 9 || x > W - 10 || y > H - 10) continue; let m = -99; for (let d = -2.5; d <= 2.5; d += .5) { const px = x + nx * d * K, py = y + ny * d * K, v = at(px, py) - Math.max(at(px + nx * 4 * K, py + ny * 4 * K), at(px - nx * 4 * K, py - ny * 4 * K)); if (v > m) m = v; } if (m > 6) ok++; } return ok / n; };
  const med = [[TL / 2, 0, 0], [TL / 2, TW, 0]].map(q => proj(cam.P, q)), alto = Math.hypot(med[0][0] - med[1][0], med[0][1] - med[1][1]), junta = Math.min(alto, Math.hypot(...[0, 1].map(i => proj(cam.P, [0, TW / 2, 0])[i] - proj(cam.P, [TL, TW / 2, 0])[i])));      // tan de canto que los bordes se confunden con la línea central: esa línea no prueba nada
  const e = [[[0, .01, 0], [TL, .01, 0]], [[0, TW - .01, 0], [TL, TW - .01, 0]], [[.01, 0, 0], [.01, TW, 0]], [[TL - .01, 0, 0], [TL - .01, TW, 0]]].map(([a, b]) => line(a, b)).sort((a, b) => b - a); return { edge: (e[0] + e[1] + e[2]) / 3, peor: e[3], mid: line([0, TW / 2, 0], [TL, TW / 2, 0], true) * Math.max(0, Math.min(1, (junta / K - 14) / 14)), alto: junta / K };
}
const grayOf = a => { const g = new Uint8Array(a.length / 4); for (let i = 0; i < g.length; i++) g[i] = (a[4 * i] * 77 + a[4 * i + 1] * 150 + a[4 * i + 2] * 29) >> 8; return g; };
function snapEdges(g, q, W, H) {              // pega cada lado a la línea blanca del borde
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4, at = (x, y) => x < 1 || y < 1 || x > W - 2 || y > H - 2 ? 0 : g[Math.round(y) * W + Math.round(x)], K = W / 960;
  const L = [0, 1, 2, 3].map(i => {
    const a = q[i], b = q[(i + 1) % 4], n0 = Math.hypot(b[0] - a[0], b[1] - a[1]); let nx = (b[1] - a[1]) / n0, ny = -(b[0] - a[0]) / n0; if (nx * (cx - a[0]) + ny * (cy - a[1]) < 0) { nx = -nx; ny = -ny; }
    const S = []; for (let k = 2; k <= 58; k++) { const u = k / 60, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u; let bs = 14, bd = null; for (let d = -5 * K; d <= 17 * K; d++) { const v = at(x + nx * d, y + ny * d) - (at(x + nx * (d - 4 * K), y + ny * (d - 4 * K)) + at(x + nx * (d + 4 * K), y + ny * (d + 4 * K))) / 2; if (v > bs) { bs = v; bd = d; } } if (bd !== null) S.push([u, bd]); }
    let bi = null; for (let i1 = 0; i1 < S.length; i1++) for (let j = i1 + 8; j < S.length; j++) { const m = (S[j][1] - S[i1][1]) / (S[j][0] - S[i1][0]), c = S[i1][1] - m * S[i1][0]; let n = 0; for (const s of S) if (Math.abs(m * s[0] + c - s[1]) < 1.6 * K) n++; if (!bi || n > bi[0]) bi = [n, m, c]; }
    const [m, c] = bi && bi[0] > 24 ? [bi[1], bi[2] - 1.2 * K] : [0, 0]; const p = [a[0] + nx * c, a[1] + ny * c], r = [b[0] + nx * (m + c), b[1] + ny * (m + c)], l = [r[1] - p[1], p[0] - r[0]]; return [...l, -(l[0] * p[0] + l[1] * p[1])];
  });
  const X = (a, b) => { const d = a[0] * b[1] - a[1] * b[0]; return [(a[1] * b[2] - b[1] * a[2]) / d, (b[0] * a[2] - a[0] * b[2]) / d]; };
  return [0, 1, 2, 3].map(i => X(L[(i + 3) % 4], L[i]));
}
function netScore(P, g, W, H) {               // la cinta blanca de la red delata qué lado es el largo
  const at = (x, y) => x < 1 || y < 1 || x > W - 2 || y > H - 2 ? 0 : g[Math.round(y) * W + Math.round(x)]; let s = 0, K = W / 960;
  for (let k = 0; k <= 30; k++) { const [x, y] = proj(P, [TL / 2, TW * k / 30, .1525]); let m = 0; for (let d = -5; d <= 5; d++) { const h = at(x, y + d * K) - (at(x, y + (d - 4) * K) + at(x, y + (d + 4) * K)) / 2, v = at(x + d * K, y) - (at(x + (d - 4) * K, y) + at(x + (d + 4) * K, y)) / 2; m = Math.max(m, h, v); } s += Math.min(60, m); } return s / 31;
}
function morph(m, W, H, r, max) {              // dilata y erosiona (o al revés), separable
  const pass = (src, mx) => { const t = new Uint8Array(src.length), o = new Uint8Array(src.length);
    for (let y = 0; y < H; y++) { let c = 0; for (let x = -r; x < W; x++) { if (x + r < W) c += src[y * W + x + r]; if (x - r - 1 >= 0) c -= src[y * W + x - r - 1]; if (x >= 0) { const len = Math.min(W - 1, x + r) - Math.max(0, x - r) + 1; t[y * W + x] = mx ? +(c > 0) : +(c === len); } } }
    for (let x = 0; x < W; x++) { let c = 0; for (let y = -r; y < H; y++) { if (y + r < H) c += t[(y + r) * W + x]; if (y - r - 1 >= 0) c -= t[(y - r - 1) * W + x]; if (y >= 0) { const len = Math.min(H - 1, y + r) - Math.max(0, y - r) + 1; o[y * W + x] = mx ? +(c > 0) : +(c === len); } } } return o; };
  return max ? pass(pass(m, 1), 0) : pass(pass(m, 0), 1);
}
function regions(m, W, H) {
  const id = new Int32Array(m.length), st = new Int32Array(m.length), out = [];
  for (let i = 0; i < m.length; i++) if (m[i] && !id[i]) { let sp = 0, n = 0; const k = out.length + 1; st[sp++] = i; id[i] = k; while (sp) { const j = st[--sp]; n++; const x = j % W; for (const q of [x ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) if (q >= 0 && q < m.length && m[q] && !id[q]) { id[q] = k; st[sp++] = q; } } out.push({ n, k, id }); }
  return out.sort((a, b) => b.n - a.n);
}
function fitQuad(reg, W, H) {
  const { id, k } = reg, P = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (id[i] === k && (id[i - 1] !== k || id[i + 1] !== k || id[i - W] !== k || id[i + W] !== k)) P.push([x, y]); }
  if (P.length < 80) return null;
  const nT = 180, R = Math.hypot(W, H) | 0, cs = Array.from({ length: nT }, (_, a) => [Math.cos(a * Math.PI / nT), Math.sin(a * Math.PI / nT)]), lines = []; let left = P;
  for (let it = 0; it < 7 && left.length > P.length * .05; it++) {
    const acc = new Uint16Array(nT * (R + 2)); let bi = 0; for (const [x, y] of left) for (let a = 0; a < nT; a++) { const j = a * (R + 2) + ((x * cs[a][0] + y * cs[a][1] + R) >> 1); if (++acc[j] > acc[bi]) bi = j; }
    const a = (bi / (R + 2)) | 0; let l = [cs[a][0], cs[a][1], -((bi % (R + 2)) * 2 + 1 - R)];
    for (let z = 0; z < 3; z++) { const I = left.filter(([x, y]) => Math.abs(l[0] * x + l[1] * y + l[2]) < 5 - z); if (I.length < 12) break; const mx = I.reduce((s, p) => s + p[0], 0) / I.length, my = I.reduce((s, p) => s + p[1], 0) / I.length; let xx = 0, yy = 0, xy = 0; for (const p of I) { xx += (p[0] - mx) ** 2; yy += (p[1] - my) ** 2; xy += (p[0] - mx) * (p[1] - my); } const th = .5 * Math.atan2(2 * xy, xx - yy); l = [-Math.sin(th), Math.cos(th), Math.sin(th) * mx - Math.cos(th) * my]; }
    const nin = left.filter(([x, y]) => Math.abs(l[0] * x + l[1] * y + l[2]) < 4); if (nin.length < 15) break; lines.push(l); left = left.filter(([x, y]) => Math.abs(l[0] * x + l[1] * y + l[2]) >= 6);
  }
  const X = (a, b) => { const d = a[0] * b[1] - a[1] * b[0]; return Math.abs(d) < .03 ? null : [(a[1] * b[2] - b[1] * a[2]) / d, (b[0] * a[2] - a[0] * b[2]) / d]; };
  let best = null; const n = lines.length, grid = []; for (let y = 2; y < H; y += 5) for (let x = 2; x < W; x += 5) grid.push([x, y, id[y * W + x] === k]);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = a + 1; c < n; c++) for (let d = b + 1; d < n; d++) {
    if (new Set([a, b, c, d]).size < 4) continue; const q = [X(lines[a], lines[b]), X(lines[b], lines[c]), X(lines[c], lines[d]), X(lines[d], lines[a])]; if (q.some(p => !p || p[0] < -W * .3 || p[0] > W * 1.3 || p[1] < -H * .3 || p[1] > H * 1.3) || !convex(q)) continue;
    let I = 0, U = 0; for (const [x, y, v] of grid) { const s = inside(q, x, y); if (s && v) I++; if (s || v) U++; } const s = I / U; if (!best || s > best.score) best = { score: s, pts: q };
  }
  return best && best.score > .6 ? Object.assign(best.pts, { score: best.score }) : null;
}
/* Mesa vista casi de canto: una tira ancha y muy baja. Se ajustan el borde de arriba y el de abajo, y las esquinas son donde acaba cada uno */
function deCanto(reg, W, H) {
  const { id, k } = reg, A = [], B = []; for (let x = 0; x < W; x++) { let a = -1, b = -1; for (let y = 0; y < H; y++) if (id[y * W + x] === k) { if (a < 0) a = y; b = y; } if (a >= 0) { A.push([x, a]); B.push([x, b]); } } if (A.length < W * .12) return null; const alto = A.map((p, i) => B[i][1] - p[1]).sort((x, y) => x - y)[A.length >> 1]; if (A.length < 5 * alto || alto < 5) return null;
  const recta = L => { let best = null; const n = L.length, st = Math.max(1, n / 24 | 0); for (let i = 0; i < n; i += st) for (let j = i + (n >> 2); j < n; j += st) { const m = (L[j][1] - L[i][1]) / (L[j][0] - L[i][0]), c = L[i][1] - m * L[i][0]; if (Math.abs(m) > .5) continue; let s = 0; for (const p of L) if (Math.abs(m * p[0] + c - p[1]) < 1.8) s++; if (!best || s > best[0]) best = [s, m, c]; } if (!best || best[0] < n * .4) return null; const I = L.filter(p => Math.abs(best[1] * p[0] + best[2] - p[1]) < 2.2), mx = I.reduce((s, p) => s + p[0], 0) / I.length, my = I.reduce((s, p) => s + p[1], 0) / I.length, m = I.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / I.reduce((s, p) => s + (p[0] - mx) ** 2, 0), c = my - m * mx, xs = I.map(p => p[0]); return { m, c, a: xs[Math.min(3, xs.length - 1)] - 2, b: xs.at(-Math.min(4, xs.length)) + 2, n: I.length / n }; };
  const u = recta(A), d = recta(B); if (!u || !d) return null; const q = [[d.a, d.m * d.a + d.c + .5], [d.b, d.m * d.b + d.c + .5], [u.b, u.m * u.b + u.c - .5], [u.a, u.m * u.a + u.c - .5]]; return convex(q) ? Object.assign(q, { score: Math.min(u.n, d.n) }) : null;
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const convex = q => { const s = q.map((p, i) => Math.sign(cross(p, q[(i + 1) % 4], q[(i + 2) % 4]))); return s.every(v => v === s[0] && v); };
function inside(q, x, y) { let s = 0; for (let i = 0; i < 4; i++) { const c = Math.sign(cross(q[i], q[(i + 1) % 4], [x, y])); if (c && s && c !== s) return false; s = s || c; } return true; }

/* ---------- Cámara a partir de las cuatro esquinas ---------- */
function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < n; i++) { let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; if (Math.abs(M[p][i]) < 1e-12) return null; [M[i], M[p]] = [M[p], M[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } } return M.map((r, i) => r[n] / r[i]); }
function homography(src, dst) { const A = [], b = []; src.forEach(([x, y], i) => { const [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(u, v); }); const h = solve(A, b); return h && [...h, 1]; }
const apply = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; };
function lm(f, p, it = 60) {                  // Levenberg-Marquardt, sin crear memoria en cada vuelta: es donde se va casi todo el tiempo
  const n = p.length, w = n + 1, A = new Float64Array(n * n), g = new Float64Array(n), M = new Float64Array(n * w), J = []; const sq = r => { let s = 0; for (let z = 0; z < r.length; z++) s += r[z] * r[z]; return s; };
  let r = f(p), e = sq(r), la = 1e-3; const m = r.length;
  for (let k = 0; k < it; k++) {
    const q0 = p.slice(); for (let i = 0; i < n; i++) { const v = p[i], h = 1e-5 * Math.max(1, Math.abs(v)); q0[i] = v + h; const x = f(q0); q0[i] = v; for (let z = 0; z < m; z++) x[z] = (x[z] - r[z]) / h; J[i] = x; }
    for (let i = 0; i < n; i++) { const a = J[i]; for (let j = i; j < n; j++) { const b = J[j]; let s = 0; for (let z = 0; z < m; z++) s += a[z] * b[z]; A[i * n + j] = A[j * n + i] = s; } let s = 0; for (let z = 0; z < m; z++) s -= a[z] * r[z]; g[i] = s; }
    let ok = false;
    for (let z = 0; z < 8; z++) {
      for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i * w + j] = A[i * n + j]; M[i * w + i] = M[i * w + i] * (1 + la) + 1e-9; M[i * w + n] = g[i]; }
      let bad = false; for (let i = 0; i < n; i++) { let b = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j * w + i]) > Math.abs(M[b * w + i])) b = j; if (Math.abs(M[b * w + i]) < 1e-12) { bad = true; break; } if (b !== i) for (let j = i; j < w; j++) { const t = M[i * w + j]; M[i * w + j] = M[b * w + j]; M[b * w + j] = t; } const d = M[i * w + i]; for (let j = i + 1; j < n; j++) { const c = M[j * w + i] / d; if (c) for (let l = i; l < w; l++) M[j * w + l] -= c * M[i * w + l]; } } if (bad) break;
      const q = p.slice(); for (let i = n - 1; i >= 0; i--) { let s = M[i * w + n]; for (let j = i + 1; j < n; j++) s -= M[i * w + j] * g_d[j]; g_d[i] = s / M[i * w + i]; } for (let i = 0; i < n; i++) q[i] += g_d[i];
      const rr = f(q), ee = sq(rr); if (ee < e) { ok = ee < e * (1 - 1e-7); p = q; r = rr; e = ee; la /= 5; break; } la *= 6; }
    if (!ok) break; }
  return { p, e, r };
}
const g_d = new Float64Array(64);
const rot = ([a, b, c]) => { const t = Math.hypot(a, b, c) || 1e-9, x = a / t, y = b / t, z = c / t, s = Math.sin(t), k = 1 - Math.cos(t); return [[1 - k * (y * y + z * z), k * x * y - s * z, k * x * z + s * y], [k * x * y + s * z, 1 - k * (x * x + z * z), k * y * z - s * x], [k * x * z - s * y, k * y * z + s * x, 1 - k * (x * x + y * y)]]; };
const rvec = R => { const t = Math.acos(Math.max(-1, Math.min(1, (R[0][0] + R[1][1] + R[2][2] - 1) / 2))); if (t < 1e-6) return [0, 0, 0]; const s = 2 * Math.sin(t); if (Math.abs(s) < 1e-4) { const v = [0, 1, 2].map(i => Math.sqrt(Math.max(0, (R[i][i] + 1) / 2))); const i = v.indexOf(Math.max(...v)); return v.map((x, j) => j === i ? x * t : Math.sign(R[i][j] || 1) * x * t); } return [(R[2][1] - R[1][2]) / s * t, (R[0][2] - R[2][0]) / s * t, (R[1][0] - R[0][1]) / s * t]; };
const WORLD = [[0, 0], [TL, 0], [TL, TW], [0, TW]];
function camera(quad, W, H, gray) {        // quad: esquinas en orden; prueba qué lado es el largo y las dos caras
  let best = null;
  for (let s = 0; s < 4; s++) for (const dir of [1, -1]) {
    const q = [0, 1, 2, 3].map(i => quad[(s + dir * i + 8) % 4]), h = homography(WORLD, q); if (!h) continue;
    for (const f0 of [.7, 1, 1.5, 2.4]) {
      const F = f0 * W, c = [[(h[0] - W / 2 * h[6]) / F, (h[3] - H / 2 * h[6]) / F, h[6]], [(h[1] - W / 2 * h[7]) / F, (h[4] - H / 2 * h[7]) / F, h[7]], [(h[2] - W / 2) / F, (h[5] - H / 2) / F, 1]], L = 2 / (Math.hypot(...c[0]) + Math.hypot(...c[1]));
      const nrm = v => { const n = Math.hypot(...v); return v.map(x => x / n); }, a = nrm(c[0]), dt = a[0] * c[1][0] + a[1] * c[1][1] + a[2] * c[1][2], b = nrm(c[1].map((x, i) => x - dt * a[i])), z = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], R = [0, 1, 2].map(i => [a[i], b[i], z[i]]), t = c[2].map(x => x * L);
      if (t[2] < 0) continue;
      const res = lm(p => { const P = pose(p, W, H); return [...WORLD.flatMap(([x, y], i) => { const [u, v] = proj(P, [x, y, 0]); return [u - q[i][0], v - q[i][1]]; }), 1.2 * Math.log(p[6] / (quad.f || .8)) ]; }, [...rvec(R), ...t, f0], 40);
      const P = pose(res.p, W, H), C = centre(P); if (!(C[2] > .05) || res.p[6] < .35 || res.p[6] > 6) continue;     // la cámara debe quedar por encima de la mesa
      const err = Math.sqrt(res.e / 8), net = gray ? netScore(P, gray, W, H) : 0, rank = err / (W * .004) - net / 9; if (!best || rank < best.rank - 1e-3) best = { rank, net, P, C, p: res.p, f: res.p[6], err, quad: q, H: h, Hi: homography(q, WORLD), W, Hh: H };
    }
  }
  if (!best) return null; const [ux] = proj(best.P, [0, TW / 2, 0]), [vx] = proj(best.P, [TL, TW / 2, 0]), [, uy] = proj(best.P, [0, TW / 2, 0]), [, vy] = proj(best.P, [TL, TW / 2, 0]);
  if (Math.abs(ux - vx) > .25 * Math.abs(uy - vy) ? ux > vx : uy < vy) { const q = [2, 3, 0, 1].map(i => best.quad[i]); return camera0(q, best, W, H); }   // X=0 a la izquierda (o más cerca)
  return best;
}
function camera0(q, b, W, H) { const h = homography(WORLD, q), flip = b.P.map(r => [-r[0], -r[1], r[2], r[3] + r[0] * TL + r[1] * TW]); const F = b.p[6] * W, t = [(flip[0][3] - W / 2 * flip[2][3]) / F, (flip[1][3] - H / 2 * flip[2][3]) / F, flip[2][3]], R = [0, 1].map(i => [0, 1, 2].map(j => (flip[i][j] - [W, H][i] / 2 * flip[2][j]) / F)); R.push(flip[2].slice(0, 3)); return { ...b, quad: q, H: h, Hi: homography(q, WORLD), P: flip, C: centre(flip), p: [...rvec(R), ...t, b.p[6]] }; }
function pose(p, W, H) { const R = rot(p), F = p[6] * W, t = [p[3], p[4], p[5]]; return [0, 1, 2].map(i => { const row = j => j < 3 ? R[i][j] : t[i]; const z = j => j < 3 ? R[2][j] : t[2]; return [0, 1, 2, 3].map(j => i === 0 ? F * row(j) + W / 2 * z(j) : i === 1 ? F * row(j) + H / 2 * z(j) : z(j)); }); }
const proj = (P, [x, y, z]) => { const w = P[2][0] * x + P[2][1] * y + P[2][2] * z + P[2][3]; return [(P[0][0] * x + P[0][1] * y + P[0][2] * z + P[0][3]) / w, (P[1][0] * x + P[1][1] * y + P[1][2] * z + P[1][3]) / w]; };
const centre = P => solve(P.map(r => r.slice(0, 3)), P.map(r => -r[3]));
function onPlane(P, u, v, z) { const A = [[P[0][0] - u * P[2][0], P[0][1] - u * P[2][1]], [P[1][0] - v * P[2][0], P[1][1] - v * P[2][1]]], b = [-(P[0][2] - u * P[2][2]) * z - P[0][3] + u * P[2][3], -(P[1][2] - v * P[2][2]) * z - P[1][3] + v * P[2][3]]; return solve(A, b); }

/* ---------- Vuelo en 3D: gravedad y aire conocidos, la cámara dice el resto ---------- */
const G = 9.81, KD = .126;
function flyS(s, dt, m) {                      // vuelo con gravedad, aire y, si se da, caída por efecto. Runge-Kutta: pocos pasos y sin saltos
  let [x, y, z, a, b, c] = s; dt = Math.max(-3, Math.min(3, dt)); const n = Math.abs(dt) < .7 ? 3 : 14, h = dt / n; for (let i = 0; i < n; i++) {
    let v = Math.sqrt(a * a + b * b + c * c), d = KD * v; const a1 = -d * a, b1 = -d * b, c1 = -G - m * v - d * c, p2 = a + a1 * h / 2, q2 = b + b1 * h / 2, r2 = c + c1 * h / 2;
    v = Math.sqrt(p2 * p2 + q2 * q2 + r2 * r2); d = KD * v; const a2 = -d * p2, b2 = -d * q2, c2 = -G - m * v - d * r2, p3 = a + a2 * h / 2, q3 = b + b2 * h / 2, r3 = c + c2 * h / 2;
    v = Math.sqrt(p3 * p3 + q3 * q3 + r3 * r3); d = KD * v; const a3 = -d * p3, b3 = -d * q3, c3 = -G - m * v - d * r3, p4 = a + a3 * h, q4 = b + b3 * h, r4 = c + c3 * h;
    v = Math.sqrt(p4 * p4 + q4 * q4 + r4 * r4); d = KD * v; x += h / 6 * (a + 2 * p2 + 2 * p3 + p4); y += h / 6 * (b + 2 * q2 + 2 * q3 + q4); z += h / 6 * (c + 2 * r2 + 2 * r3 + r4);
    a += h / 6 * (a1 + 2 * a2 + 2 * a3 - d * p4); b += h / 6 * (b1 + 2 * b2 + 2 * b3 - d * q4); c += h / 6 * (c1 + 2 * c2 + 2 * c3 - G - m * v - d * r4); } return [x, y, z, a, b, c]; }
const fly = (s, dt) => flyS(s, dt, 0);
function fitFlight(cam, pts, fps, anchors = []) {   // pts [{t,x,y}] en píxeles; anchors [{t,p:[x,y,z],w}] puntos 3D conocidos (botes)
  const P = cam.P, T = pts[0].t, n = pts.length, A = Array.from({ length: 6 }, () => Array(6).fill(0)), b = Array(6).fill(0); if (n < (anchors.length ? 3 : 5)) return null;
  const add = (r, y, w) => { for (let i = 0; i < 6; i++) { b[i] += w * r[i] * y; for (let j = 0; j < 6; j++) A[i][j] += w * r[i] * r[j]; } };
  const dep = P[2][0] * TL / 2 + P[2][1] * TW / 2 + P[2][3];
  for (const p of pts) { const u = (p.t - T) / fps; for (const [k, q] of [[0, p.x], [1, p.y]]) { const c = [0, 1, 2, 3].map(j => (P[k][j] - q * P[2][j]) / dep); add([c[0], c[1], c[2], c[0] * u, c[1] * u, c[2] * u], -c[3] + c[2] * G * u * u / 2, 1); } }
  for (const a of anchors) { const u = (a.t - T) / fps; for (let i = 0; i < 3; i++) { const r = Array(6).fill(0); r[i] = 1; r[i + 3] = u; add(r, a.p[i] + (i === 2 ? G * u * u / 2 : 0), 4e4); } }
  const s0 = solve(A, b); if (!s0 || Math.hypot(s0[3], s0[4], s0[5]) > 60) return null;
  const sel = n > 24 ? pts.filter((_, i) => i % Math.ceil(n / 24) === 0) : pts;
  const res = lm(s => [...sel.flatMap(p => { const [u, v] = proj(P, fly(s, (p.t - T) / fps)); const d = Math.hypot(u - p.x, v - p.y), w = d > 4 ? Math.sqrt(4 / d) : 1; return [(u - p.x) * w, (v - p.y) * w]; }), ...anchors.flatMap(a => { const q = fly(s, (a.t - T) / fps); return a.p.map((v, i) => (q[i] - v) * 60 * (a.w || 1)); })], s0, 25);
  const at = t => fly(res.p, (t - T) / fps), v = res.p.slice(3); return { at, v0: v, speed: Math.hypot(...v), rms: Math.sqrt(res.e / sel.length), T };
}
if (typeof module !== 'undefined') module.exports = { cross, TL, TW, BR, G, KD, WORLD, findTable, camera, proj, onPlane, inside, homography, apply, fitFlight, fly, lm, solve };
