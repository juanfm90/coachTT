// Lee el vídeo por trozos (MP4/MOV) y saca todos los fotogramas con el decodificador del móvil, sin subir nada.
const fourcc = (d, i) => String.fromCharCode(d.getUint8(i), d.getUint8(i + 1), d.getUint8(i + 2), d.getUint8(i + 3));
function boxes(d, a, b, type) { const out = []; while (a + 8 <= b) { let size = d.getUint32(a), head = 8; if (size === 1) { size = Number(d.getBigUint64(a + 8)); head = 16; } if (size < 8) break; if (!type || fourcc(d, a + 4) === type) out.push([a + head, Math.min(a + size, b), fourcc(d, a + 4)]); a += size; } return out; }
function sampleTable(mv, stbl, ts) {           // dónde está y a qué hora va cada muestra de una pista
  const sub = (p, t) => p && boxes(mv, p[0], p[1], t)[0], u = (b, i) => mv.getUint32(b[0] + 4 * i), box = t => sub(stbl, t), sz = box('stsz'), sc = box('stsc'), co = box('stco'), co64 = box('co64'), tt = box('stts'), ct = box('ctts'), ss = box('stss'), fixed = u(sz, 1), n = u(sz, 2); if (!n) return null;
  const S = new Array(n); let s = 0, run = 0; for (let c = 0; c < u(co || co64, 1) && s < n; c++) { while (run + 1 < u(sc, 1) && u(sc, 2 + 3 * (run + 1)) <= c + 1) run++; let off = co ? u(co, 2 + c) : Number(mv.getBigUint64(co64[0] + 8 + 8 * c)); for (let k = u(sc, 3 + 3 * run); k-- && s < n; s++) { const z = fixed || u(sz, 3 + s); S[s] = { off, size: z, key: !ss, t: 0 }; off += z; } }
  let t = 0, i = 0; for (let r = 0; r < u(tt, 1); r++) for (let k = u(tt, 2 + 2 * r), d = u(tt, 3 + 2 * r); k-- && i < n; i++) { S[i].t = t; t += d; } const dur = t / ts;
  if (ct) { i = 0; for (let r = 0; r < u(ct, 1); r++) for (let k = u(ct, 2 + 2 * r), d = mv.getInt32(ct[0] + 12 + 8 * r); k-- && i < n; i++) S[i].t += d; }
  const m0 = S.reduce((a, q) => Math.min(a, q.t), Infinity); for (const q of S) q.t = (q.t - m0) / ts; if (ss) for (let k = 0; k < u(ss, 1); k++) S[u(ss, 2 + k) - 1].key = true;
  return { S, dur, m0: m0 / ts };
}
/* MP4 troceado (descargas de internet, grabadores de pantalla): las muestras no están en el índice, sino repartidas en trozos «moof» */
async function fragSamples(file, mv, trak, ts) {
  const id = mv.getUint32(boxes(mv, trak[0], trak[1], 'tkhd')[0][0] + (mv.getUint8(boxes(mv, trak[0], trak[1], 'tkhd')[0][0]) ? 20 : 12)), mvex = boxes(mv, 8, mv.byteLength, 'mvex')[0]; if (!mvex) return null; const tx = boxes(mv, mvex[0], mvex[1], 'trex').find(b => mv.getUint32(b[0] + 4) === id), def = tx ? [mv.getUint32(tx[0] + 12), mv.getUint32(tx[0] + 16), mv.getUint32(tx[0] + 20)] : [0, 0, 0];
  const S = []; let pos = 0, T = 0; while (pos + 8 <= file.size) {
    const h = new DataView(await file.slice(pos, pos + 16).arrayBuffer()); let size = h.getUint32(0); const type = fourcc(h, 4); if (size === 1) size = Number(h.getBigUint64(8)); if (size === 0) size = file.size - pos; if (size < 8) break;
    if (type === 'moof') { const d = new DataView(await file.slice(pos, pos + size).arrayBuffer()); let fin = pos; for (const tf of boxes(d, 8, d.byteLength, 'traf')) {
      const u = i => d.getUint32(i), hd = boxes(d, tf[0], tf[1], 'tfhd')[0]; if (!hd) continue; const fl = u(hd[0]) & 0xffffff; let p = hd[0] + 8, base = fl & 0x20000 ? pos : fin, [dur, siz, flg] = def; if (fl & 1) { base = Number(d.getBigUint64(p)); p += 8; } if (fl & 2) p += 4; if (fl & 8) { dur = u(p); p += 4; } if (fl & 16) { siz = u(p); p += 4; } if (fl & 32) flg = u(p); const mia = u(hd[0] + 4) === id;
      const dt = boxes(d, tf[0], tf[1], 'tfdt')[0]; if (dt && mia) T = d.getUint8(dt[0]) ? Number(d.getBigUint64(dt[0] + 4)) : u(dt[0] + 4); let off = base;
      for (const tr of boxes(d, tf[0], tf[1], 'trun')) { const f = u(tr[0]) & 0xffffff, n = u(tr[0] + 4); let q = tr[0] + 8, uno = null; if (f & 1) { off = base + d.getInt32(q); q += 4; } if (f & 4) { uno = u(q); q += 4; }
        for (let i = 0; i < n; i++) { let a = dur, z = siz, g = i === 0 && uno !== null ? uno : flg, c = 0; if (f & 256) { a = u(q); q += 4; } if (f & 512) { z = u(q); q += 4; } if (f & 1024) { g = u(q); q += 4; } if (f & 2048) { c = d.getInt32(q); q += 4; } if (mia) { S.push({ off, size: z, key: !(g >>> 16 & 1), t: T + c }); T += a; } off += z; } }
      fin = off; } }
    pos += size; }
  if (!S.length) return null; S[0].key = true; const m0 = S.reduce((a, q) => Math.min(a, q.t), Infinity); for (const q of S) q.t = (q.t - m0) / ts; return { S, dur: (T - m0) / ts, m0: m0 / ts };
}
/* WebM y MKV (lo que suelen dar los descargadores de YouTube): se recorre el fichero apuntando dónde está cada fotograma */
async function openWebm(file, que = 1) {
  const DENTRO = new Set([0x18538067, 0x1F43B675, 0x1654AE6B, 0xAE, 0xE0, 0xE1, 0xA0, 0x1549A966]), VENT = 4 << 20; let w0 = 0, w = new Uint8Array(0), pos = 0, scale = 1e6, ct = 0, last = null; const TR = [];
  const need = async (p, n) => { if (p < w0 || p + n > w0 + w.length) { w0 = p; w = new Uint8Array(await file.slice(p, p + Math.max(n, VENT)).arrayBuffer()); } return w.subarray(p - w0, Math.min(w.length, p - w0 + n)); };
  while (pos < file.size - 2) {
    const h = await need(pos, 20); let l = 1; while (l < 5 && !(h[0] & 0x100 >> l)) l++; if (l > 4) break; let id = 0; for (let i = 0; i < l; i++) id = id * 256 + h[i];
    let k = 1; while (k < 9 && !(h[l] & 0x100 >> k)) k++; if (k > 8) break; let size = h[l] & (0xff >> k), llena = size === (0xff >> k); for (let i = 1; i < k; i++) { size = size * 256 + h[l + i]; if (h[l + i] !== 255) llena = false; } pos += l + k;
    if (id === 0xAE) TR.push({ S: [] }); const tr = TR.at(-1); if (DENTRO.has(id)) continue; if (llena) break;
    if (id === 0xA3 || id === 0xA1) { const b = await need(pos, 12); let n = 1; while (n < 5 && !(b[0] & 0x100 >> n)) n++; let num = b[0] & (0xff >> n); for (let i = 1; i < n; i++) num = num * 256 + b[i]; const t = TR.find(z => z.num === num); last = null; if (t) t.S.push(last = { off: pos + n + 3, size: size - n - 3, key: id === 0xA1 || !!(b[n + 2] & 128), t: (ct + ((b[n] << 8 | b[n + 1]) << 16 >> 16)) * scale / 1e9 }); }
    else if (id === 0xFB) { if (last) last.key = false; }
    else if ([0x2AD7B1, 0xD7, 0x83, 0x86, 0x63A2, 0xB0, 0xBA, 0x9F, 0xB5, 0xE7].includes(id) && size < 1e6) { const b = (await need(pos, size)).slice(), n = b.reduce((a, v) => a * 256 + v, 0), dv = new DataView(b.buffer);
      if (id === 0x2AD7B1) scale = n; else if (id === 0xE7) ct = n; else if (tr) { if (id === 0xD7) tr.num = n; else if (id === 0x83) tr.tipo = n; else if (id === 0x86) tr.id = String.fromCharCode(...b).replace(/\0+$/, ''); else if (id === 0x63A2) tr.priv = b; else if (id === 0xB0) tr.w = n; else if (id === 0xBA) tr.h = n; else if (id === 0x9F) tr.ch = n; else tr.rate = size === 8 ? dv.getFloat64(0) : dv.getFloat32(0); } }
    pos += size; }
  const t = TR.find(z => z.tipo === que && z.S.length > 2); if (!t) return null; const p = t.priv, S = t.S, hx = n => n.toString(16).padStart(2, '0'); let codec, desc; const m0 = S.reduce((a, q) => Math.min(a, q.t), Infinity); let fin = 0; for (const q of S) { q.t -= m0; fin = Math.max(fin, q.t); } S[0].key = true; const dur = fin + fin / Math.max(1, S.length - 1);
  if (que === 2) { if (t.id === 'A_OPUS') codec = 'opus'; else if (/^A_AAC/.test(t.id) && p) codec = 'mp4a.40.' + (p[0] >> 3); else return null; return { file, codec, desc: p, ch: t.ch || 2, rate: t.id === 'A_OPUS' ? 48000 : t.rate || 48000, S, dur, m0 }; }
  if (t.id === 'V_VP9') codec = 'vp09.00.51.08'; else if (t.id === 'V_VP8') codec = 'vp8'; else if (t.id === 'V_AV1') codec = p ? av1Name(i => p[i]) : 'av01.0.09M.08'; else if (t.id === 'V_MPEG4/ISO/AVC' && p) { codec = 'avc1.' + hx(p[1]) + hx(p[2]) + hx(p[3]); desc = p; } else if (t.id === 'V_MPEGH/ISO/HEVC' && p) { codec = hevcName(i => p[i]); desc = p; } else return null;
  return { file, codec, desc, w: t.w, h: t.h, rot: 0, S, dur, m0, fps: S.length / dur };
}
const av1Name = by => `av01.${by(1) >> 5}.${String(by(1) & 31).padStart(2, '0')}${by(2) >> 7 ? 'H' : 'M'}.${by(2) & 64 ? '10' : '08'}`;
function hevcName(by) { let c = (by(2) << 24 | by(3) << 16 | by(4) << 8 | by(5)) >>> 0, r = 0; for (let i = 0; i < 32; i++) r = (r << 1 | (c >>> i & 1)) >>> 0; const k = []; for (let i = 6; i < 12; i++) k.push(by(i)); while (k.length && !k[k.length - 1]) k.pop(); return `hvc1.${['', 'A', 'B', 'C'][by(1) >> 6]}${by(1) & 31}.${r.toString(16)}.${by(1) & 32 ? 'H' : 'L'}${by(12)}` + k.map(x => '.' + x.toString(16)).join(''); }
async function openMp4(file) {
  if (file.size > 40 && new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0) === 0x1A45DFA3) return openWebm(file);
  const get = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer()); let pos = 0, mv = null;
  while (pos + 8 <= file.size) { const h = await get(pos, Math.min(pos + 16, file.size)); let size = h.getUint32(0); const type = fourcc(h, 4); if (size === 1) size = Number(h.getBigUint64(8)); if (size === 0) size = file.size - pos; if (size < 8) break; if (type === 'moov') { mv = await get(pos, pos + size); break; } pos += size; }
  if (!mv) return null;
  for (const trak of boxes(mv, 8, mv.byteLength, 'trak')) {
    const sub = (p, t) => p && boxes(mv, p[0], p[1], t)[0], mdia = sub(trak, 'mdia'), hdlr = sub(mdia, 'hdlr'); if (!hdlr || fourcc(mv, hdlr[0] + 8) !== 'vide') continue;
    const stbl = sub(sub(mdia, 'minf'), 'stbl'), mdhd = sub(mdia, 'mdhd'), tkhd = sub(trak, 'tkhd'), u = (b, i) => mv.getUint32(b[0] + 4 * i), v1 = mv.getUint8(mdhd[0]), ts = mv.getUint32(mdhd[0] + (v1 ? 20 : 12));
    const mo = tkhd[0] + (mv.getUint8(tkhd[0]) ? 52 : 40), ma = mv.getInt32(mo) / 65536, mb = mv.getInt32(mo + 4) / 65536, rot = Math.round(Math.atan2(mb, ma) / Math.PI * 2 + 4) % 4;
    const stsd = sub(stbl, 'stsd'), e = boxes(mv, stsd[0] + 8, stsd[1])[0], w = mv.getUint16(e[0] + 24), h = mv.getUint16(e[0] + 26), cfg = boxes(mv, e[0] + 78, e[1]).find(b => /avcC|hvcC|vpcC|av1C/.test(b[2])); if (!cfg) return null;
    const by = i => mv.getUint8(cfg[0] + i), hx = n => n.toString(16).padStart(2, '0'); let codec, desc = new Uint8Array(mv.buffer.slice(cfg[0], cfg[1]));
    if (cfg[2] === 'avcC') codec = 'avc1.' + hx(by(1)) + hx(by(2)) + hx(by(3));
    else if (cfg[2] === 'hvcC') codec = hevcName(by);
    else if (cfg[2] === 'vpcC') { codec = `vp09.${String(by(4)).padStart(2, '0')}.${by(5)}.${String(by(6) >> 4).padStart(2, '0')}`; desc = undefined; }
    else { codec = av1Name(by); desc = undefined; }
    const Q = sampleTable(mv, stbl, ts) || await fragSamples(file, mv, trak, ts); if (!Q) return null; const { S, dur } = Q, n = S.length;
    return { file, codec, desc, w, h, rot, S, dur, m0: Q.m0, fps: n / dur };
  }
  return null;
}
async function readSamples(v, a, b) { const S = v.S.slice(a, b), lo = Math.min(...S.map(s => s.off)), hi = Math.max(...S.map(s => s.off + s.size)); if (hi - lo < 24e6) { const buf = new Uint8Array(await v.file.slice(lo, hi).arrayBuffer()); return S.map(s => buf.subarray(s.off - lo, s.off - lo + s.size)); } return Promise.all(S.map(async s => new Uint8Array(await v.file.slice(s.off, s.off + s.size).arrayBuffer()))); }
function painter(w, h, rot) {                  // dibuja derecho y a 960 px de lado largo
  const [vw, vh] = rot % 2 ? [h, w] : [w, h], k = 960 / Math.max(vw, vh), W = Math.round(vw * k), H = Math.round(vh * k), cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H }), cx = cv.getContext('2d', { willReadFrequently: true });
  return { W, H, cv, read(img) { cx.setTransform(1, 0, 0, 1, 0, 0); if (rot) { cx.translate(W / 2, H / 2); cx.rotate(rot * Math.PI / 2); const [a, b] = rot % 2 ? [H, W] : [W, H]; cx.drawImage(img, -a / 2, -b / 2, a, b); } else cx.drawImage(img, 0, 0, W, H); return cx.getImageData(0, 0, W, H).data; } };
}
const toGray = a => { const g = new Uint8Array(a.length >> 2); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (a[j] * 77 + a[j + 1] * 150 + a[j + 2] * 29) >> 8; return g; };
function median(list) { const o = new Uint8ClampedArray(list[0].length), v = [], m = list.length; for (let i = 0; i < o.length; i++) { for (let k = 0; k < m; k++) { let x = list[k][i], j = k; while (j && v[j - 1] > x) { v[j] = v[j - 1]; j--; } v[j] = x; } o[i] = v[m >> 1]; } return o; }
/* recibe fotogramas en orden y guarda, de cada uno, las manchas que podrían ser la bola */
async function withoutSound(file) {            // deja fuera la pista de sonido (a veces viene dañada y bloquea la reproducción)
  let pos = 0; while (pos + 8 <= file.size) { const h = new DataView(await file.slice(pos, Math.min(pos + 16, file.size)).arrayBuffer()); let size = h.getUint32(0); if (size === 1) size = Number(h.getBigUint64(8)); if (size === 0) size = file.size - pos; if (size < 8) return null;
    if (fourcc(h, 4) === 'moov') { const buf = await file.slice(pos, pos + size).arrayBuffer(), d = new DataView(buf); let hit = 0; for (const t of boxes(d, 8, d.byteLength, 'trak')) { const m = boxes(d, t[0], t[1], 'mdia')[0], k = m && boxes(d, m[0], m[1], 'hdlr')[0]; if (k && fourcc(d, k[0] + 8) !== 'vide') { [102, 114, 101, 101].forEach((c, i) => d.setUint8(t[0] - 4 + i, c)); hit++; } } return hit ? new Blob([file.slice(0, pos), buf, file.slice(pos + size)], { type: 'video/mp4' }) : null; } pos += size; }
  return null;
}
/* ¿Cámara fija o en mano? Compara los fotogramas de muestra con el que mejor enseña la mesa */
function plan(shots, W, H, times) {
  const bg = median(shots), all = deep => { const o = []; let ok = 0; for (const i of shots.map((_, i) => i).sort((a, b) => a * 5 % shots.length - b * 5 % shots.length)) { const t = findTable(shots[i], W, H, deep); if (t) o.push({ i, t }); if (deep && t && sureTable(t.cam) && ++ok > 2) break; } return o; }, sorted = l => l.sort((a, b) => a.t.cam.rank - b.t.cam.rank), good = l => l.length && sureTable(l[0].t.cam); let T0 = findTable(bg, W, H, 0), ts = sorted(all(0)); if (!good(ts) && !(T0 && sureTable(T0.cam))) { ts = sorted(all(1)); if (!good(ts)) T0 = findTable(bg, W, H, 1) || T0; }
  const i0 = ts.length ? ts[0].i : shots.length >> 1, g = shots.map(toGray), st = Stabilizer(g[i0], W, H), mv = [], Mv = { [i0]: ID };
  for (const dir of [1, -1]) { st.reset(); for (let i = i0 + dir; i >= 0 && i < shots.length; i += dir) { const M = st.track(g[i], true); Mv[i] = M; mv.push(M ? shift(M, W, H) : 99); } } st.reset(); mv.sort((a, b) => a - b); const moving = mv.length > 2 && mv[mv.length >> 1] > 2.5;
  if (!moving) { let T = T0; for (const x of ts.slice(0, 4)) if (!T || x.t.cam.rank < T.cam.rank - .3) T = x.t; const otras = []; for (const x of [...ts.map(z => z.t), T0, ...ts.flatMap(z => z.t.otras || []), ...(T0?.otras || [])].filter(z => z && z !== T).sort((a, b) => a.cam.rank - b.cam.rank)) if (otras.length < 4 && ![T, ...otras].some(z => z.cam.quad.every((p, i) => Math.hypot(p[0] - x.cam.quad[i][0], p[1] - x.cam.quad[i][1]) < W * .02))) otras.push(x); return { bg, T, otras: otras.map(z => z.cam.quad), st: null }; }
  // si las mesas vistas en varios momentos caen en el mismo sitio, los enlaces entre fotogramas lejanos son buenos y se aprovechan
  const q0 = ts.length ? ts[0].t.cam.quad : null, sz = q0 && Math.hypot(q0[0][0] - q0[2][0], q0[0][1] - q0[2][1]), chk = ts.slice(1).filter(x => sureTable(x.t.cam)).map(x => { const M = Mv[x.i]; return !!M && [0, 2].some(o => q0.every((p, i) => { const [a, b] = apply(M, ...x.t.cam.quad[(i + o) % 4]); return Math.hypot(a - p[0], b - p[1]) < .04 * sz; })); });
  return { bg: shots[i0], T: ts.length ? ts[0].t : null, st: { seeded: !chk.length || chk.every(Boolean) ? st : null, t: times[i0], fotos: shots.map((a, i) => ({ a, g: g[i], time: times[i] })), tabs: ts.flatMap(x => [x.t, ...(good(ts) && sureTable(x.t.cam) ? [] : x.t.otras || [])].map(t => ({ time: times[x.i], quad: t.cam.quad, rank: t.cam.rank, sure: sureTable(t.cam) }))) } };
}
/* Colores de la ropa a cada lado de la mesa, para reconocer a los jugadores cuando cambian de campo */
function clothes(bg, cam, W, H) {
  const zone = f => { const q = []; for (const x of [-1.7, -.05]) for (const y of [-.5, TW + .5]) for (const z of [-.6, .95]) { const X = f ? TL - x : x; if (cam.P[2][0] * X + cam.P[2][1] * y + cam.P[2][2] * z + cam.P[2][3] < .3) return null; q.push(proj(cam.P, [X, y, z])); } const c = (v, m) => Math.max(0, Math.min(m, Math.round(v))); return [c(Math.min(...q.map(p => p[0])), W - 1), c(Math.min(...q.map(p => p[1])), H - 1), c(Math.max(...q.map(p => p[0])), W - 1), c(Math.max(...q.map(p => p[1])), H - 1)]; }, Z = [zone(0), zone(1)], out = []; let last = -9;
  return Z[0] && Z[1] ? { out, push(a, t, M) { if (t - last < .35) return; last = t; const T = M ? inv(M) : null; out.push([t, ...Z.map(([x0, y0, x1, y1]) => { const h = new Uint16Array(64); for (let y = y0; y < y1; y += 4) for (let x = x0; x < x1; x += 4) { let u = x, v = y; if (T) { [u, v] = apply(T, x, y); u = Math.round(u); v = Math.round(v); if (u < 0 || v < 0 || u >= W || v >= H) continue; } const i = 4 * (v * W + u), j = 4 * (y * W + x); if (Math.abs(a[i] - bg[j]) + Math.abs(a[i + 1] - bg[j + 1]) + Math.abs(a[i + 2] - bg[j + 2]) > 80) h[(a[i] >> 6) * 16 + (a[i + 1] >> 6) * 4 + (a[i + 2] >> 6)]++; } return h; })]); } } : null;
}
function collector(W, H, fps, bgGray, plan, saque) {
  const len = saque ? lentas(W, H, fps) : null;      // práctica de saque: segunda búsqueda para no perder la bola arriba del todo
  if (plan) { let st = plan.seeded; const all = []; const k = Math.max(1, Math.round(fps / 60)), find = BallFinder(W, H), ring = [], C = [], ts = [], Ms = [], A = new Uint8Array(W * H), B = new Uint8Array(W * H); let other = 0, n = 0, L = ID; const to = (q, z, buf) => { const T = mul(inv(z.M), q.M); return shift(T, W, H) < .2 ? z.g : warpTo(z.g, T, W, H, buf); };
    const aRef = (q, z) => { const [x, y] = apply(q.M, z.x, z.y), [x2, y2] = apply(q.M, z.x + 8, z.y + 8), k = Math.hypot(x2 - x, y2 - y) / 11.314; return { ...z, x, y, n: z.n * k * k, wide: z.wide * k, long: z.long * k }; };
    return { C, ts, Ms, len, push(rgba, t) { const g = toGray(rgba); st ||= Stabilizer(g, W, H); const M = st.track(g), ok = !!M; n++; if (!ok) other++; else L = M; all.push([t, L]); ring.push({ g, rgba, t, M: L, ok }); if (ring.length > 2 * k + 1) ring.shift(); if (ring.length === 2 * k + 1) { const q = ring[k]; C.push(ring.every(z => z.ok) ? find(to(q, ring[0], A), q.g, to(q, ring[2 * k], B), q.rgba).map(z => tidy(aRef(q, z))) : []); ts.push(q.t); Ms.push(q.M); } len?.push({ g, rgba, t, M: L, ok }, (z, c, b) => to(c, z, b ? B : A), aRef); }, stats: () => { if (plan.seeded) return { other: other / Math.max(1, n), Ms };      // al acabar, todo pasa al fotograma donde mejor se vio la mesa (de los que concuerdan con los demás)
      const at = t => all.reduce((a, b) => Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a, all[0])[1], tabs = plan.tabs.map(z => { const M = at(z.time); return { ...z, M, q0: z.quad.map(p => apply(M, ...p)) }; }), size = z => Math.hypot(z.q0[0][0] - z.q0[2][0], z.q0[0][1] - z.q0[2][1]), same = (a, b) => [0, 2].some(o => a.q0.every((p, i) => Math.hypot(p[0] - b.q0[(i + o) % 4][0], p[1] - b.q0[(i + o) % 4][1]) < .06 * size(a))); for (const z of tabs) z.votes = tabs.filter(y => same(z, y)).length + (z.sure ? .5 : 0);
      // cada mesa candidata se mira en todas las fotos, no solo en la suya: la buena lo parece en todas
      const grupos = []; for (const z of [...tabs].sort((a, b) => a.rank - b.rank)) { const g = grupos.find(y => same(y, z) || same(z, y)); if (g) z.jefe = g; else grupos.push(z); } const mira = z => { const L = plan.fotos.map(f => { const T = inv(at(f.time)); return mesaEn(z.q0.map(p => apply(T, ...p)), f.g, f.a, W, H); }).filter(v => v !== null).sort((a, b) => a - b); z.todas = L.length ? L[L.length >> 1] : 99; }; if (tabs.length > 1 && plan.fotos) grupos.forEach(mira);
      const nota = z => (z.todas ?? z.rank) - 1.2 * Math.min(4, z.votes), sale0 = grupos.sort((a, b) => nota(a) - nota(b))[0]; let best = sale0; const fina = q => { const c = camera(q, W, H); return !c || tableLook(c, plan.fotos[0].g, W, H).alto < 45; };
      if (best && best.todas !== undefined && !fina(best.q0)) { const M = [best, ...tabs.filter(z => z.jefe === best)]; M.forEach(z => z.todas ?? mira(z)); best = M.sort((a, b) => a.todas - b.todas)[0]; } if (best && plan.fotos) { const c = camera(best.q0, W, H), Q = c && WORLD.map(([x, y]) => proj(c.P, [x, y, 0])); if (c && tableLook(c, plan.fotos[0].g, W, H).alto < 45) { const F = plan.fotos.filter((_, i) => i % 2 === 0).map(f => ({ a: f.a, T: inv(at(f.time)) })), q = ajustaColor(best.q0, F, W, H), z = camera(q, W, H); if (z && z.err < 4) { let Q2 = z && WORLD.map(([x, y]) => proj(z.P, [x, y, 0]));
        // y se remata con las rayas blancas, foto a foto; vale la mediana
        const L = plan.fotos.map(f => { const T = inv(at(f.time)), c = camera(Q2.map(p => apply(T, ...p)), W, H, f.g); if (!c) return null; c.look = tableLook(c, f.g, W, H); tela(c, f.a, W, H); const o = polish({ quad: c.quad, cam: c }, f.g, W, H), V = inv(T), e = o.quad.map(p => apply(V, ...p)), k = [0, 2].find(k => Q2.every((p, i) => Math.hypot(p[0] - e[(i + k) % 4][0], p[1] - e[(i + k) % 4][1]) < 30)); return k === undefined ? null : [0, 1, 2, 3].map(i => e[(i + k) % 4]); }).filter(Boolean); const md = l => l.sort((a, b) => a - b)[l.length >> 1]; if (L.length > 3) Q2 = Q2.map((_, i) => [0, 1].map(k => md(L.map(q => q[i][k])))); const V = inv(best.M); best.quad = Q2.map(p => apply(V, ...p)); best.q0 = Q2; } } }
      const R = inv(best ? best.M : at(plan.t)); for (const c of [...C, ...(len ? len.C : [])]) for (let i = 0; i < c.length; i++) { const z = c[i], [x, y] = apply(R, z.x, z.y), [a, b] = apply(R, z.x + 8, z.y + 8), k = Math.hypot(a - x, b - y) / 11.314; Object.assign(z, { x: +x.toFixed(2), y: +y.toFixed(2), n: +((z.n || 0) * k * k).toFixed(1), wide: +(z.wide * k).toFixed(1), long: +(z.long * k).toFixed(1) }); }
      return { other: other / Math.max(1, n), Ms: Ms.map(M => mul(R, M)), ...(best ? { quad: best.quad, refT: best.time, votes: best.votes } : {}) }; } }; }
  const k = Math.max(1, Math.round(fps / 60)), find = BallFinder(W, H), ring = [], C = [], ts = []; let other = 0, n = 0;
  return { C, ts, len, push(rgba, t) { const g = toGray(rgba); let d = 0, m = 0; for (let y = 6; y < H; y += 12) for (let x = 6; x < W; x += 12) { m++; if (Math.abs(g[y * W + x] - bgGray[y * W + x]) > 34) d++; } const cut = d / m > .42; n++; if (cut) other++; ring.push({ g, rgba, t, cut }); if (ring.length > 2 * k + 1) ring.shift(); if (ring.length === 2 * k + 1) { const q = ring[k]; C.push(ring.some(z => z.cut) ? [] : find(ring[0].g, q.g, ring[2 * k].g, q.rgba).map(tidy)); ts.push(q.t); } len?.push({ g, rgba, t, ok: !cut }, z => z.g); }, stats: () => ({ other: other / Math.max(1, n) }) };
}
const tidy = z => ({ x: +z.x.toFixed(2), y: +z.y.toFixed(2), n: +z.n.toFixed(1), w: Math.round(z.w), long: +z.long.toFixed(1), wide: +z.wide.toFixed(1), ang: +z.ang.toFixed(2), c: +z.c.toFixed(2), c0: +(z.c0 ?? z.c).toFixed(2) });
/* Descodifica a partir de una muestra clave. En el móvil el descodificador puede caerse (otra app lo pide, poca memoria, demasiados a la vez):
   se abre otro y se sigue desde la última imagen buena, y si insiste se prueba sin aceleración. Solo se rinde si no avanza. */
async function decodeRun(v, conf, sale, stopped, cae) {
  const S = v.S, soft = { ...conf, hardwareAcceleration: 'prefer-software' }, haySoft = (await VideoDecoder.isConfigSupported(soft).catch(() => ({}))).supported, zz = ms => new Promise(r => setTimeout(r, ms)); let hecho = -1, mal = 0, roto = null;
  for (;;) {
    let a = 0; if (hecho >= 0) for (let k = 0; k < S.length; k++) if (S[k].key && Math.round(S[k].t * 1e6) <= hecho) a = k; const antes = hecho; let fail = null, dec = null;
    try {
      dec = new VideoDecoder({ output: f => { const t = f.timestamp; if (t > hecho && !roto) { hecho = t; try { sale(f); } catch (e) { roto = e; } } f.close(); }, error: e => fail = e }); dec.configure(mal > 1 && haySoft ? soft : conf);
      for (; a < S.length && !fail; a += 40) { const d = await readSamples(v, a, Math.min(S.length, a + 40)); for (let j = 0; j < d.length && !fail; j++) {
        let quieto = 0, h = hecho, t = performance.now(); while (dec.decodeQueueSize > 12 && !fail) { await zz(3); const n = performance.now(); quieto += Math.min(40, n - t); t = n; if (hecho !== h) { h = hecho; quieto = 0; } if (quieto > 15000) fail = new Error('el descodificador se ha quedado parado'); if (stopped()) break; }
        if (stopped()) { if (dec.state !== 'closed') dec.close(); return true; } if (roto) throw roto; if (!fail) dec.decode(new EncodedVideoChunk({ type: S[a + j].key ? 'key' : 'delta', timestamp: Math.round(S[a + j].t * 1e6), data: d[j] })); } }
      if (!fail) await dec.flush();
    } catch (e) { fail ||= e; }
    if (dec && dec.state !== 'closed') dec.close(); if (roto) throw roto; if (!fail) return false;
    mal = hecho > antes + 2e6 ? 1 : mal + 1; if (mal > 4) throw fail; cae?.(fail); await zz(400 * mal); if (stopped()) return true;
  }
}
const lento = col => col.len ? { C: col.len.C, ts: col.len.ts, filo: col.len.filo, fps: col.len.fps } : undefined;
async function analyseMp4(v, post, stopped, saque) {
  const conf = { codec: v.codec, codedWidth: v.w, codedHeight: v.h, description: v.desc, optimizeForLatency: false }; if (typeof VideoDecoder === 'undefined' || !(await VideoDecoder.isConfigSupported(conf).catch(() => ({}))).supported) { post({ type: 'motivo', t: typeof VideoDecoder === 'undefined' ? 'este navegador no sabe leer vídeos imagen a imagen' : `este navegador no sabe leer el formato ${v.codec}` }); return null; }
  const P = painter(v.w, v.h, v.rot), keys = v.S.map((s, i) => s.key ? i : -1).filter(i => i >= 0), shots = [], when = []; let fail = null;
  const at = [...new Set([.06, .17, .28, .39, .5, .61, .72, .83, .94].map(q => keys.reduce((a, k) => Math.abs(v.S[k].t - q * v.dur) < Math.abs(v.S[a].t - q * v.dur) ? k : a, keys[0])))];
  for (let vez = 0; vez < 4 && !shots.length; vez++) {      // unas cuantas imágenes repartidas, para encontrar la mesa
    fail = null; if (vez) await new Promise(r => setTimeout(r, 400 * vez)); if (stopped()) return { stop: 1 }; let dec = null; const pocas = at.length < 4 || vez > 1, st = Math.max(1, Math.floor(Math.min(v.S.length, 900) / 9)); let c = 0;
    try { dec = new VideoDecoder({ output: f => { if (!pocas || c++ % st === 0) { shots.push(P.read(f).slice()); when.push(f.timestamp / 1e6); } f.close(); }, error: e => fail = e }); dec.configure(vez === 3 ? { ...conf, hardwareAcceleration: 'prefer-software' } : conf);
      if (pocas) { const n = Math.min(v.S.length, 900); for (let a = 0; a < n && !fail; a += 60) { const d = await readSamples(v, a, Math.min(n, a + 60)); for (let i = 0; i < d.length && !fail; i++) dec.decode(new EncodedVideoChunk({ type: v.S[a + i].key ? 'key' : 'delta', timestamp: Math.round(v.S[a + i].t * 1e6), data: d[i] })); while (dec.decodeQueueSize > 20 && !fail) await new Promise(r => setTimeout(r, 4)); } }
      else for (const k of at) { if (fail) break; const [d] = await readSamples(v, k, k + 1); dec.decode(new EncodedVideoChunk({ type: 'key', timestamp: Math.round(v.S[k].t * 1e6), data: d })); }
      if (!fail) await dec.flush(); } catch (e) { fail ||= e; } if (dec && dec.state !== 'closed') dec.close(); }
  if (!shots.length) throw fail || new Error('sin imagen');
  const { bg, T, otras, st } = plan(shots, P.W, P.H, when), step = v.fps > 90 && v.dur > 60 ? Math.round(v.fps / 60) : 1, col = collector(P.W, P.H, v.fps / step, toGray(bg), st, saque), ropa = T && (!st || st.seeded) ? clothes(bg, T.cam, P.W, P.H) : null; post({ type: 'mesa', mano: !!st, W: P.W, H: P.H, bg: bg.slice(), quad: T && T.cam.quad });
  let i = 0, last = 0; const total = v.S.length;
  if (await decodeRun(v, conf, f => { if (i++ % step === 0) { const im = P.read(f), t = f.timestamp / 1e6; col.push(im, t); ropa?.push(im, t, col.Ms?.at(-1)); } if (i - last > 40) { last = i; post({ type: 'avance', p: i / total }); } }, stopped, e => post({ type: 'tropiezo', t: String(e?.message || e) }))) return { stop: 1 };
  const s = col.stats(), z = when.indexOf(s.refT); if (z >= 0 && shots[z] !== bg) post({ type: 'mesa', mano: true, W: P.W, H: P.H, bg: shots[z].slice(), quad: s.quad }); return { W: P.W, H: P.H, nat: Math.max(v.w, v.h), dur: v.dur, fps: v.fps / step, C: col.C, ts: col.ts, L: lento(col), otras, quad: T && T.cam.quad, ropa: ropa && ropa.out, ...s };
}
/* Plan B para otros formatos: se reproduce a media velocidad y se capturan los fotogramas */
async function analysePlaying(video, post, stopped, saque) {
  if (!video.requestVideoFrameCallback || !video.videoWidth) throw new Error('formato'); const P = painter(video.videoWidth, video.videoHeight, 0), dur = video.duration, shots = [], when = [], seek = t => new Promise((r, j) => { const o = setTimeout(() => j(new Error('formato')), 15000); video.addEventListener('seeked', () => { clearTimeout(o); setTimeout(r, 60); }, { once: true }); video.currentTime = t; });
  video.muted = true; for (const q of [.06, .17, .28, .39, .5, .61, .72, .83, .94]) { await seek(q * dur); shots.push(P.read(video).slice()); when.push(video.currentTime); }
  const { bg, T, st } = plan(shots, P.W, P.H, when); post({ type: 'mesa', mano: !!st, W: P.W, H: P.H, bg: bg.slice(), quad: T && T.cam.quad }); await seek(0);
  const est = []; let col = null, prev = -1, fps = 30, rate = .5; const early = [];
  await new Promise((res, rej) => {
    const cb = (_, m) => { if (stopped()) { video.pause(); return res(); } const t = m.mediaTime; if (t > prev + 1e-4) { const g = P.read(video); if (!col) { early.push([g, t]); if (prev >= 0) est.push(t - prev); if (est.length >= 24) { fps = Math.min(120, Math.round(1 / est.slice().sort((a, b) => a - b)[est.length >> 2])); rate = Math.min(1, 45 / fps); video.playbackRate = Math.max(.25, rate); col = collector(P.W, P.H, fps, toGray(bg), st, saque); early.forEach(e => col.push(...e)); } } else { for (let k = Math.round((t - prev) * fps) - 1; k-- > 0 && k < 6;) col.push(g, t); col.push(g, t); } prev = t; if (col && col.ts.length % 30 === 0) post({ type: 'avance', p: t / dur }); } if (!video.ended) video.requestVideoFrameCallback(cb); };
    video.playbackRate = .5; video.requestVideoFrameCallback(cb); video.addEventListener('ended', () => setTimeout(res, 100), { once: true }); video.play().catch(rej);
  });
  if (stopped() || !col) return { stop: 1 }; return { slow: 1, W: P.W, H: P.H, fps, C: col.C, ts: col.ts, L: lento(col), quad: T && T.cam.quad, ...col.stats() };
}
