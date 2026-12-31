/* Sonido: a qué hora suena cada golpe seco (pala, mesa, panel). Se lee la pista de audio por trozos, sin cargar el vídeo entero. */
async function moovOf(file) { let pos = 0; while (pos + 8 <= file.size) { const h = new DataView(await file.slice(pos, Math.min(pos + 16, file.size)).arrayBuffer()); let size = h.getUint32(0); const type = fourcc(h, 4); if (size === 1) size = Number(h.getBigUint64(8)); if (size === 0) size = file.size - pos; if (size < 8) return null; if (type === 'moov') return new DataView(await file.slice(pos, pos + size).arrayBuffer()); pos += size; } return null; }
async function openSound(file) {
  const mv = await moovOf(file); if (!mv) return null;
  for (const trak of boxes(mv, 8, mv.byteLength, 'trak')) {
    const sub = (p, t) => p && boxes(mv, p[0], p[1], t)[0], mdia = sub(trak, 'mdia'), hdlr = sub(mdia, 'hdlr'); if (!hdlr || fourcc(mv, hdlr[0] + 8) !== 'soun') continue;
    const stbl = sub(sub(mdia, 'minf'), 'stbl'), mdhd = sub(mdia, 'mdhd'), ts = mv.getUint32(mdhd[0] + (mv.getUint8(mdhd[0]) ? 20 : 12)), stsd = sub(stbl, 'stsd'), e = boxes(mv, stsd[0] + 8, stsd[1])[0]; if (!e || e[2] !== 'mp4a') return null;
    let ch = mv.getUint16(e[0] + 16), rate = mv.getUint32(e[0] + 24) / 65536, desc = null, aot = 2;
    for (let i = e[0]; i < e[1] - 8 && !desc; i++) if (fourcc(mv, i) === 'esds') for (let k = i + 8; k < e[1] - 3; k++) if (mv.getUint8(k) === 4) {      // esds: se busca la configuración del descodificador (etiqueta 5)
      const len = q => { let n = 0, b; do { b = mv.getUint8(q++); n = n << 7 | b & 127; } while (b & 128); return [n, q]; }; let [, q] = len(k + 1); if (mv.getUint8(q) !== 0x40) continue; q += 13; if (mv.getUint8(q) !== 5) continue; const [n, d] = len(q + 1); desc = new Uint8Array(mv.buffer.slice(d, d + n)); break; }
    if (!desc?.length) return null; aot = desc[0] >> 3; const Q = sampleTable(mv, stbl, ts); return Q && { file, codec: 'mp4a.40.' + aot, desc, ch: ch || 1, rate: rate || ts, S: Q.S, dur: Q.dur, m0: Q.m0, entrada: new Uint8Array(mv.buffer.slice(e[0] - 8, e[1])) };
  } return null;
}
function onsetFinder(rate) {                   // energía entre 1,5 y 7 kHz cada 2 ms; un golpe es un salto brusco
  const bq = (type, f) => { const w = 2 * Math.PI * f / rate, c = Math.cos(w), al = Math.sin(w) / 1.414, a0 = 1 + al, b = type === 'hp' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [(1 - c) / 2, 1 - c, (1 - c) / 2]; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const [b0, b1, b2] = b.map(v => v / a0), a1 = -2 * c / a0, a2 = (1 - al) / a0; return x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const F = [bq('hp', 1500), bq('hp', 1500), bq('lp', Math.min(7000, rate * .42)), bq('lp', Math.min(7000, rate * .42))], hop = Math.round(rate * .002), E = []; let acc = 0, n = 0, t0 = null;
  return { push(x, t) { t0 ??= t; const at = Math.round((t - t0) * rate); if (at - (E.length * hop + n) > hop * 3) { while (E.length * hop < at) E.push(0); n = 0; acc = 0; } for (let i = 0; i < x.length; i++) { let v = x[i]; for (const f of F) v = f(v); acc += v * v; if (++n === hop) { E.push(acc / hop); acc = 0; n = 0; } } },
    done() { const L = []; for (let i = 0; i + 1 < E.length; i++) L.push(.5 * Math.log((E[i] + E[i + 1]) / 2 + 1e-10)); const out = [], k = 12, d = L.map((v, i) => { if (i <= k) return 0; const w = L.slice(i - k, i - 1).sort((a, b) => a - b); return v - w[w.length >> 1]; }), P = []; for (let i = 1; i + 1 < d.length; i++) if (d[i] > 1.2 && d[i] >= d[i - 1] && d[i] > d[i + 1]) P.push(i); P.sort((a, b) => d[b] - d[a]); const no = new Set(); for (const i of P) { if (no.has(i)) continue; out.push([+(t0 + i * .002).toFixed(4), +d[i].toFixed(2)]); for (let j = i - 9; j < i + 10; j++) no.add(j); } return out.sort((a, b) => a[0] - b[0]); } };
}
async function soundHits(file, stopped = () => false) {
  try {
    if (typeof AudioDecoder === 'undefined') return null; const a = await openSound(file); if (!a) return null; const conf = { codec: a.codec, description: a.desc, sampleRate: a.rate, numberOfChannels: a.ch }; if (!(await AudioDecoder.isConfigSupported(conf).catch(() => ({}))).supported) return null;
    let fin = null, fail = null, buf = null, mix = null; const dec = new AudioDecoder({ error: e => fail = e, output: d => { try { const n = d.numberOfFrames; fin ||= onsetFinder(d.sampleRate); if (!mix || mix.length < n) { mix = new Float32Array(n); buf = new Float32Array(n); } mix.fill(0); const C = Math.min(2, d.numberOfChannels); for (let c = 0; c < C; c++) { d.copyTo(buf.subarray(0, n), { planeIndex: c, format: 'f32-planar' }); for (let i = 0; i < n; i++) mix[i] += buf[i] / C; } fin.push(mix.subarray(0, n), d.timestamp / 1e6); } catch (e) { fail = e; } d.close(); } }); dec.configure(conf);
    for (let i = 0; i < a.S.length && !fail; i += 200) { if (stopped()) { dec.close(); return null; } const D = await readSamples(a, i, Math.min(a.S.length, i + 200)); D.forEach((x, k) => { if (!fail) dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(a.S[i + k].t * 1e6), data: x })); }); while (dec.decodeQueueSize > 100 && !fail) await new Promise(r => setTimeout(r, 3)); }
    if (!fail) await dec.flush(); if (dec.state !== 'closed') dec.close(); return fail || !fin ? null : fin.done();      // si el audio está dañado, se sigue sin él
  } catch { return null; }
}
