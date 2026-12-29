'use strict';
/*
 * Passerelle vocale : quand deux box refusent la liaison directe, la voix, la caméra et l'écran passent
 * par le PC qui héberge (et par le réseau Palabre). Rien n'est enregistré en chemin.
 */
const Pas = {
  aud: null, vid: {}, tick: null,
  /* Certains téléphones n'ont pas les outils audio et vidéo rapides : on passe alors au son compressé simple et à des images JPEG. */
  simple: !!window.PSIMPLE || !(window.AudioEncoder && window.AudioDecoder && window.VideoEncoder && window.VideoDecoder && window.MediaStreamTrackProcessor),
  plain() { const l = S.voice[V.chan] || []; return this.simple || this.to().some((u) => l.find((x) => x.uid === u)?.simple); },
  host() { const h = V.chan && ofChan(V.chan)?._h; return h?.passe && h.ok ? h : null; },
  to() { const l = []; for (const [u, p] of V.peers) if (p.relay) l.push(u); return l; },
  b64(chunk) { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); },
  send(d) { const h = this.host(), to = this.to(); if (!h || !to.length || h.ws?.readyState !== 1 || h.ws.bufferedAmount > 400000) return false; h.ws.send(JSON.stringify({ op: 'voice.son', d: { chan: V.chan, to, ...d } })); return true; },
  watch(uid, p) { p.wait = setTimeout(() => { if (V.peers.get(uid) === p && p.pc.connectionState !== 'connected') this.on(uid, p); }, 5000); },
  state(uid, p) { const s = p.pc.connectionState; if (s === 'connected') this.off(uid, p); else if (s === 'failed') this.on(uid, p); },
  on(uid, p) {
    if (p.relay || V.peers.get(uid) !== p || !this.host()) return; p.relay = true; p.vd = {}; p.next = 0; actx ||= new AudioContext(); actx.resume().catch(() => {}); p.out = actx.createMediaStreamDestination(); p.audio.srcObject = p.out.stream; V.meter(uid, p.out.stream);
    this.tick ||= setInterval(() => this.run(), 1000); for (const v of Object.values(this.vid)) v.key = true; this.run(); draw.stage();
  },
  off(uid, p) { clearTimeout(p.wait); if (!p.relay) return; this.close(p); p.relay = false; p.streams = { ...p.dir }; p.audio.srcObject = p.live || null; if (p.live) V.meter(uid, p.live); this.run(); draw.stage(); },
  close(p) { clearTimeout(p.wait); try { p.ad?.close(); } catch { /* déjà fermé */ } p.ad = null; for (const v of Object.values(p.vd || {})) this.shut(v); p.vd = {}; p.out = null; },
  shut(v) { try { v.dec.close(); } catch { /* déjà fermé */ } v.st.getTracks().forEach((t) => t.stop()); },
  /* Démarre ou arrête l'envoi selon ce qui est allumé et s'il y a quelqu'un à qui l'envoyer. */
  run() {
    const go = !!V.chan && this.to().length > 0, plain = go && this.plain(); if (plain && !(this.host()?.passe >= 2)) return; if (this.aud && (!go || this.aud.src !== V.mic || this.aud.plain !== plain)) { this.aud.stop(); this.aud = null; } if (go && V.mic && !this.aud) { this.aud = plain ? this.voiceS(V.mic) : this.voice(V.mic); this.aud.plain = plain; }
    for (const k of ['cam', 'screen']) { if (this.vid[k] && (!go || this.vid[k].src !== V[k] || this.vid[k].plain !== plain)) { this.vid[k].stop(); delete this.vid[k]; } if (go && V[k] && !this.vid[k]) { this.vid[k] = plain ? this.videoS(k, V[k]) : this.video(k, V[k]); this.vid[k].plain = plain; } }
    for (const [u, p] of V.peers) if (p.relay) { const x = (S.voice[V.chan] || []).find((q) => q.uid === u); for (const i of Object.keys(p.vd)) if (x && x.cam !== i && x.screen !== i) { this.shut(p.vd[i]); delete p.vd[i]; delete p.streams[i]; } }
    if (!go) { clearInterval(this.tick); this.tick = null; }
  },
  read(track, each) { const t = track.clone(), r = new MediaStreamTrackProcessor({ track: t }).readable.getReader(); let dead = false; t.enabled = true; (async () => { while (!dead) { const { value, done } = await r.read(); if (done) break; try { each(value); } catch (e) { console.warn('passerelle', e); dead = true; } finally { value.close(); } } })().catch(() => {}); return () => { dead = true; r.cancel().catch(() => {}); t.stop(); }; },
  voice(src) {
    let enc = null, last = 0, n = 0; const stop = this.read(src.getAudioTracks()[0], (f) => {
      const m = V.meters.get(S.me.id), now = Date.now(); if ((m?.level || 0) > 0.006) last = now; if (!V.talking() || now - last > 500) return;
      if (!enc) { enc = new AudioEncoder({ output: (c) => this.send({ k: 'a', n: n++, x: this.b64(c), r: enc.sr, c: enc.ch, t: c.timestamp }), error: (e) => console.warn('voix', e) }); enc.sr = f.sampleRate; enc.ch = f.numberOfChannels; enc.configure({ codec: 'opus', sampleRate: f.sampleRate, numberOfChannels: f.numberOfChannels, bitrate: 32000, opus: { frameDuration: 60000 } }); }
      if (enc.encodeQueueSize < 20) enc.encode(f);
    }); return { src, stop() { stop(); try { enc?.close(); } catch { /* déjà fermé */ } } };
  },
  video(kind, src) {
    const me = { src, key: true }, max = kind === 'screen' ? 1280 : 480, gap = kind === 'screen' ? 125 : 100; let enc = null, last = 0, keyAt = 0, n = 0, cv = null, w = 0, h = 0;
    const stop = this.read(src.getVideoTracks()[0], (f) => {
      const now = performance.now(); if (now - last < gap - 8 || (this.host()?.ws?.bufferedAmount || 0) > 200000) return; last = now; const k = Math.min(1, max / f.displayWidth), W = Math.round(f.displayWidth * k / 2) * 2, H = Math.round(f.displayHeight * k / 2) * 2;
      if (!enc || W !== w || H !== h) { w = W; h = H; cv = new OffscreenCanvas(w, h); if (!enc) enc = new VideoEncoder({ output: (c) => { if (!this.send({ k: 'v', id: src.id, n: n++, key: c.type === 'key', x: this.b64(c), t: c.timestamp, w, h })) me.key = true; }, error: (e) => console.warn('image', e) }); enc.configure({ codec: 'vp8', width: w, height: h, bitrate: kind === 'screen' ? 700000 : 250000, framerate: 10, latencyMode: 'realtime' }); me.key = true; }
      if (enc.encodeQueueSize > 2) return; cv.getContext('2d').drawImage(f, 0, 0, w, h); const g = new VideoFrame(cv, { timestamp: Math.round(now * 1000) }), key = me.key || now - keyAt > 5000; if (key) { keyAt = now; me.key = false; } enc.encode(g, { keyFrame: key }); g.close();
    }); me.stop = () => { stop(); try { enc?.close(); } catch { /* déjà fermé */ } }; return me;
  },
  /* Son simple : 16 kHz, 4 bits par échantillon (ADPCM), paquets de 60 ms. */
  voiceS(src) {
    actx ||= new AudioContext(); actx.resume().catch(() => {}); const copy = new MediaStream([src.getAudioTracks()[0].clone()]); copy.getTracks()[0].enabled = true; const s = actx.createMediaStreamSource(copy), sp = actx.createScriptProcessor(2048, 1, 1), z = actx.createGain(), step = actx.sampleRate / 16000; z.gain.value = 0; let pos = 0, acc = 0, cnt = 0, buf = [], last = 0, n = 0; const st = { p: 0, i: 0 };
    sp.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0), now = Date.now(); let m = 0; for (const v of x) m += v * v; if (Math.sqrt(m / x.length) > 0.006) last = now; const on = V.talking() && now - last <= 500;
      for (const v of x) { acc += v; cnt++; if (++pos >= step) { pos -= step; buf.push(acc / cnt); acc = cnt = 0; } } if (!on) { buf = []; return; }
      while (buf.length >= 960) { const o = ADP.enc(buf.splice(0, 960), st); let t = ''; for (const c of o) t += String.fromCharCode(c); this.send({ k: 'a', f: 'p', n: n++, x: btoa(t), r: 16000, c: 1, t: 0 }); }
    }; s.connect(sp); sp.connect(z); z.connect(actx.destination); return { src, stop() { sp.onaudioprocess = null; s.disconnect(); sp.disconnect(); z.disconnect(); copy.getTracks().forEach((t) => t.stop()); } };
  },
  videoS(kind, src) {
    const v = document.createElement('video'), cv = document.createElement('canvas'), max = kind === 'screen' ? 1000 : 400; v.muted = true; v.playsInline = true; v.srcObject = new MediaStream(src.getVideoTracks()); v.play().catch(() => {}); let n = 0, busy = false;
    const t = setInterval(() => { if (busy || !v.videoWidth || (this.host()?.ws?.bufferedAmount || 0) > 150000) return; const k = Math.min(1, max / v.videoWidth); cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); busy = true; cv.toBlob(async (b) => { try { if (b) { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); this.send({ k: 'v', f: 'j', id: src.id, n: n++, key: true, x: btoa(s), t: 0 }); } } finally { busy = false; } }, 'image/jpeg', 0.5); }, kind === 'screen' ? 300 : 150);
    return { src, stop() { clearInterval(t); v.srcObject = null; } };
  },
  got({ from, sid, d }) {
    const p = V.peers.get(from); if (!p || p.sid !== sid || p.pc.connectionState === 'connected') return; if (!p.relay) this.on(from, p); if (!p.relay) return; const bin = Uint8Array.from(atob(d.x), (c) => c.charCodeAt(0));
    if (d.k === 'a') {
      if (d.f === 'p') { const y = ADP.dec(bin), b = actx.createBuffer(1, y.length, 16000); b.getChannelData(0).set(y); return this.plan(p, b); }
      if (!window.AudioDecoder) return;
      if (!p.ad || p.ad.state === 'closed') { p.ad = new AudioDecoder({ output: (a) => this.play(p, a), error: (e) => console.warn('voix', e) }); p.ad.configure({ codec: 'opus', sampleRate: +d.r || 48000, numberOfChannels: +d.c === 2 ? 2 : 1 }); }
      return p.ad.decode(new EncodedAudioChunk({ type: 'key', timestamp: +d.t || 0, data: bin }));
    }
    const x = (S.voice[V.chan] || []).find((q) => q.uid === from), id = String(d.id); if (!x || (x.cam !== id && x.screen !== id)) return; let v = p.vd[id];
    if (d.f === 'j') { if (!v?.jpg) { if (v) this.shut(v); const cv = document.createElement('canvas'); cv.width = 16; cv.height = 9; cv.getContext('2d'); v = p.vd[id] = { jpg: true, cv, n: -1, st: cv.captureStream(), dec: { close() {} } }; p.streams[id] = v.st; draw.stage(); } if (v.busy) return; v.busy = true; return createImageBitmap(new Blob([bin], { type: 'image/jpeg' })).then((im) => { if (v.cv.width !== im.width || v.cv.height !== im.height) { v.cv.width = im.width; v.cv.height = im.height; } v.cv.getContext('2d').drawImage(im, 0, 0); im.close(); }).catch(() => {}).finally(() => { v.busy = false; }); }
    if (!window.VideoDecoder) return; if (v?.jpg) { this.shut(v); v = null; }
    if (!v || v.dec.state === 'closed') { if (!d.key) return; const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = 16; cv.height = 9; v = p.vd[id] = { n: -1, st: cv.captureStream(), dec: null }; v.dec = new VideoDecoder({ output: (f) => { if (cv.width !== f.displayWidth || cv.height !== f.displayHeight) { cv.width = f.displayWidth; cv.height = f.displayHeight; } g.drawImage(f, 0, 0); f.close(); }, error: (e) => console.warn('image', e) }); v.dec.configure({ codec: 'vp8' }); p.streams[id] = v.st; draw.stage(); }
    // Une image perdue en route : on attend la prochaine image complète.
    if (!d.key && d.n !== v.n + 1) return; v.n = d.n; v.dec.decode(new EncodedVideoChunk({ type: d.key ? 'key' : 'delta', timestamp: +d.t || 0, data: bin }));
  },
  play(p, a) {
    if (!p.out) return a.close(); const b = actx.createBuffer(a.numberOfChannels, a.numberOfFrames, a.sampleRate); for (let c = 0; c < a.numberOfChannels; c++) a.copyTo(b.getChannelData(c), { planeIndex: c, format: 'f32-planar' }); a.close(); this.plan(p, b);
  },
  plan(p, b) {
    if (!p.out) return; const now = actx.currentTime; if (p.next < now + 0.01) p.next = now + 0.12; else if (p.next > now + 0.6) return; const s = actx.createBufferSource(); s.buffer = b; s.connect(p.out); s.start(p.next); p.next += b.duration;
  },
};
/* ADPCM IMA */
const ADP = {
  S: (() => { const l = []; for (let v = 7; l.length < 89; v = Math.max(v + 1, Math.floor(v * 1.1))) l.push(Math.min(32767, v)); return l; })(), I: [-1, -1, -1, -1, 2, 4, 6, 8],
  step(st, c) { const s = this.S[st.i]; let d = s >> 3; if (c & 4) d += s; if (c & 2) d += s >> 1; if (c & 1) d += s >> 2; st.p = Math.max(-32768, Math.min(32767, st.p + (c & 8 ? -d : d))); st.i = Math.max(0, Math.min(88, st.i + this.I[c & 7])); return st.p; },
  enc(f, st) { const o = new Uint8Array(3 + (f.length >> 1)); o[0] = st.p & 255; o[1] = (st.p >> 8) & 255; o[2] = st.i; for (let i = 0; i < f.length; i++) { const v = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767))), s = this.S[st.i]; let d = v - st.p, c = 0; if (d < 0) { c = 8; d = -d; } if (d >= s) { c |= 4; d -= s; } if (d >= s >> 1) { c |= 2; d -= s >> 1; } if (d >= s >> 2) c |= 1; this.step(st, c); o[3 + (i >> 1)] |= i & 1 ? c << 4 : c; } return o; },
  dec(b) { const st = { p: ((b[0] | (b[1] << 8)) << 16) >> 16, i: Math.min(88, b[2]) }, o = new Float32Array((b.length - 3) * 2); for (let i = 0; i < o.length; i++) o[i] = this.step(st, i & 1 ? b[3 + (i >> 1)] >> 4 : b[3 + (i >> 1)] & 15) / 32768; return o; },
};
