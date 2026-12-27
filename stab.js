// Cámara en mano: sigue puntos fijos de la escena y calcula, para cada fotograma, cómo pasar sus píxeles a los del fotograma de referencia.
function pyr(g, W, H) { const L = []; let a = g, w = W, h = H; for (let l = 0; l < 4; l++) { const w2 = w >> 1, h2 = h >> 1, b = new Uint8Array(w2 * h2); for (let y = 0; y < h2; y++) for (let x = 0, i = 2 * y * w; x < w2; x++, i += 2) b[y * w2 + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1] + 2) >> 2; L.push({ g: b, w: w2, h: h2 }); a = b; w = w2; h = h2; } return L; }
function corners(P, max = 110) {               // esquinas nítidas repartidas por la imagen (nivel 480 px)
  const { g, w, h } = P, cx = 12, cy = 8, best = []; for (let c = 0; c < cx * cy; c++) best.push([]);
  for (let y = 10; y < h - 10; y += 2) for (let x = 10; x < w - 10; x += 2) { let a = 0, b = 0, c = 0; for (let v = -3; v <= 3; v += 1) for (let u = -3; u <= 3; u += 1) { const i = (y + v) * w + x + u, gx = g[i + 1] - g[i - 1], gy = g[i + w] - g[i - w]; a += gx * gx; b += gy * gy; c += gx * gy; } const s = (a + b) / 2 - Math.sqrt((a - b) ** 2 / 4 + c * c); if (s < 900) continue; const q = best[Math.min(cy - 1, (y * cy / h) | 0) * cx + Math.min(cx - 1, (x * cx / w) | 0)]; if (q.some(z => Math.abs(z[0] - x) + Math.abs(z[1] - y) < 12)) { const z = q.find(z => Math.abs(z[0] - x) + Math.abs(z[1] - y) < 12); if (s > z[2]) { z[0] = x; z[1] = y; z[2] = s; } } else { q.push([x, y, s]); q.sort((m, n) => n[2] - m[2]); if (q.length > 2) q.pop(); } }
  return best.flat().sort((a, b) => b[2] - a[2]).slice(0, max).map(p => [p[0], p[1]]);
}
function lk(A, B, x, y, gx, gy) {              // desplazamiento de un parche, de grueso a fino; coordenadas del nivel 0
  let u = gx, v = gy; const R = 6;
  for (let l = 2; l >= 0; l--) {
    const a = A[l], b = B[l], s = 1 << l, px = x / s, py = y / s; if (px < R + 1 || py < R + 1 || px > a.w - R - 3 || py > a.h - R - 3) { if (l) continue; return null; }
    const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, n = (2 * R + 1) ** 2, T = new Float32Array(n), Ix = new Float32Array(n), Iy = new Float32Array(n); let xx = 0, yy = 0, xy = 0, k = 0; const S = (P, X, Y) => { const i = Y * P.w + X; return P.g[i]; }, bl = (P, X, Y, f, g) => (S(P, X, Y) * (1 - f) + S(P, X + 1, Y) * f) * (1 - g) + (S(P, X, Y + 1) * (1 - f) + S(P, X + 1, Y + 1) * f) * g;
    for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++, k++) { const X = x0 + p, Y = y0 + q; T[k] = bl(a, X, Y, fx, fy); const ix = (bl(a, X + 1, Y, fx, fy) - bl(a, X - 1, Y, fx, fy)) / 2, iy = (bl(a, X, Y + 1, fx, fy) - bl(a, X, Y - 1, fx, fy)) / 2; Ix[k] = ix; Iy[k] = iy; xx += ix * ix; yy += iy * iy; xy += ix * iy; }
    const D = xx * yy - xy * xy; if (D < 1e3) { if (l) continue; return null; } let err = 0;
    for (let it = 0; it < 8; it++) { const X = px + u / s, Y = py + v / s, X0 = Math.floor(X), Y0 = Math.floor(Y), f = X - X0, h = Y - Y0; if (X0 < R + 1 || Y0 < R + 1 || X0 > b.w - R - 3 || Y0 > b.h - R - 3) return null; let bx = 0, by = 0; err = 0; k = 0; let mean = 0; const df = new Float32Array(n); for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++, k++) { df[k] = bl(b, X0 + p, Y0 + q, f, h) - T[k]; mean += df[k]; } mean /= n; for (k = 0; k < n; k++) { const e = df[k] - mean; bx += e * Ix[k]; by += e * Iy[k]; err += Math.abs(e); } err /= n; const du = -(yy * bx - xy * by) / D, dv = -(xx * by - xy * bx) / D; u += du * s; v += dv * s; if (du * du + dv * dv < 4e-4) break; }
    if (l === 0 && err > 12) return null;
  }
  return [u, v];
}
function robust(src, dst, hom) {               // afín u homografía resistente a lo que se mueve por su cuenta (el jugador)
  const n = src.length; if (n < 8) return null; let q = 12345; const rnd = m => (q = (q * 16807) % 2147483647) % m, aff = I => { const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0]; for (const i of I) { const r = [src[i][0], src[i][1], 1]; for (let a = 0; a < 3; a++) { bx[a] += r[a] * dst[i][0]; by[a] += r[a] * dst[i][1]; for (let b = 0; b < 3; b++) A[a][b] += r[a] * r[b]; } } const p = solve(A, bx), s = solve(A, by); return p && s && [...p, ...s, 0, 0, 1]; };
  const inl = (M, t) => { const I = []; for (let i = 0; i < n; i++) { const [x, y] = apply(M, src[i][0], src[i][1]); if (Math.hypot(x - dst[i][0], y - dst[i][1]) < t) I.push(i); } return I; };
  let best = []; for (let k = 0; k < 90; k++) { const a = rnd(n), b = rnd(n), c = rnd(n); if (a === b || b === c || a === c || Math.abs(cross(src[a], src[b], src[c])) < 1500) continue; const M = aff([a, b, c]); if (!M || Math.abs(M[0] - 1) > .35 || Math.abs(M[4] - 1) > .35) continue; const I = inl(M, 2); if (I.length > best.length) best = I; }
  if (best.length < Math.max(7, n * .22)) return null; let M = aff(best), I = inl(M, 2); M = aff(I); if (!M) return null;
  if (hom && I.length > 16) { const f = p => { const m = [...p, 1]; return I.flatMap(i => { const [x, y] = apply(m, src[i][0] / 100, src[i][1] / 100); return [x - dst[i][0], y - dst[i][1]]; }); }, r = lm(f, [M[0] * 100, M[1] * 100, M[2], M[3] * 100, M[4] * 100, M[5], 0, 0], 12), p = r.p, m = [p[0] / 100, p[1] / 100, p[2], p[3] / 100, p[4] / 100, p[5], p[6] / 100, p[7] / 100, 1], J = inl(m, 2); if (J.length >= I.length) { M = m; I = J; } }
  M.n = I.length; M.res = I.reduce((s, i) => { const [x, y] = apply(M, src[i][0], src[i][1]); return s + Math.hypot(x - dst[i][0], y - dst[i][1]); }, 0) / I.length; return M;
}
const mul = (A, B) => { const C = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]); return C.map(v => v / C[8]); };
const inv = m => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D).map((v, _, z) => v / z[8]); };
const up = M => [M[0], M[1], M[2] * 2, M[3], M[4], M[5] * 2, M[6] / 2, M[7] / 2, 1], ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];      // de 480 a 960 px
function Stabilizer(ref, W, H) {               // track(gris) -> matriz de este fotograma a la referencia
  const P0 = pyr(ref, W, H); let keys = [{ P: P0, pts: corners(P0[0]), M: ID }], last = ID, prev = null, bad = 0;
  const near = K => shift(mul(inv(K.M), last), P0[0].w, P0[0].h);
  return { reset() { last = ID; prev = null; }, track(g, seed) {
    const P = pyr(g, W, H); let best = null;
    const attempt = (K, guess) => { const G = inv(guess), s = [], d = []; for (const [x, y] of K.pts) { const [a, b] = apply(G, x, y), r = lk(K.P, P, x, y, a - x, b - y); if (r) { s.push([x + r[0], y + r[1]]); d.push([x, y]); } } const M = robust(s, d, true); return M && { M: mul(K.M, M), n: M.n, res: M.res, of: K.pts.length }; };
    for (const K of keys.slice().sort((a, b) => near(a) - near(b)).slice(0, 3)) { const r = attempt(K, mul(inv(K.M), last)); if (r && (!best || r.n / r.of > best.n / best.of + .05)) best = r; if (best && best.n / best.of > .5) break; }
    if ((!best || best.n / best.of < .35) && prev) { prev.pts ||= corners(prev.P[0]); const r = attempt(prev, ID); if (r && (!best || r.n > best.n * 1.3)) { best = r; best.near = 1; } }
    if (!best || best.n / best.of < .2) for (const K of [keys[0], keys[keys.length - 1]]) { const [dx, dy] = coarse(K.P[2], P[2]), r = attempt(K, [1, 0, -dx * 4, 0, 1, -dy * 4, 0, 0, 1]); if (r && (!best || r.n > best.n * 1.2)) best = r; }        // perdido: búsqueda amplia
    if (best && best.n / best.of < (best.near ? .16 : .3)) best = null; if (!best) { bad++; prev = { P, M: last }; return null; }
    last = best.M; if ((seed || best.n / best.of < .45) && best.n > 10) keys.push({ P, pts: corners(P[0]), M: best.M }); if (keys.length > 14) keys.splice(9, 1); prev = { P, M: best.M }; const U = up(best.M); U.q = best.n / best.of; return U;
  }, get bad() { return bad; } };
}
function coarse(a, b) {                       // desplazamiento global aproximado entre dos miniaturas
  let best = [1e9, 0, 0]; for (let dy = -22; dy <= 22; dy += 1) for (let dx = -44; dx <= 44; dx += 1) { let s = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(a.h, a.h - dy); y += 3) for (let x = Math.max(0, -dx); x < Math.min(a.w, a.w - dx); x += 3) { s += Math.abs(a.g[y * a.w + x] - b.g[(y + dy) * a.w + x + dx]); n++; } s = s / n + (Math.abs(dx) + Math.abs(dy)) * .03; if (n > 150 && s < best[0]) best = [s, dx, dy]; } return [best[1], best[2]];
}
function warpTo(src, A, W, H, out) {           // out(x,y) = src(A·(x,y)); enteros de 8 bits de fracción
  for (let y = 0; y < H; y++) { let X = A[1] * y + A[2], Y = A[4] * y + A[5], Z = A[7] * y + 1; const pers = Math.abs(A[6]) + Math.abs(A[7]) > 1e-7; for (let x = 0, o = y * W; x < W; x++, o++, X += A[0], Y += A[3], Z += A[6]) { const u = pers ? X / Z : X, v = pers ? Y / Z : Y, i = u | 0, j = v | 0; if (u < 0 || v < 0 || i >= W - 1 || j >= H - 1) { out[o] = 255; continue; } const f = ((u - i) * 256) | 0, g = ((v - j) * 256) | 0, k = j * W + i; out[o] = ((src[k] * (256 - f) + src[k + 1] * f) * (256 - g) + (src[k + W] * (256 - f) + src[k + W + 1] * f) * g) >> 16; } }
  return out;
}
const shift = (M, W, H) => Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => { const [a, b] = apply(M, x, y); return Math.hypot(a - x, b - y); }));
if (typeof module !== 'undefined') module.exports = { pyr, corners, lk, robust, mul, inv, up, ID, Stabilizer, warpTo, shift };
