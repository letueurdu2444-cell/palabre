'use strict';
/*
 * Passerelle vocale : quand deux box refusent la liaison directe, la voix, la caméra et l'écran passent
 * par le PC qui héberge (et par le réseau Palabre). Rien n'est enregistré en chemin.
 */
const Pas = {
  aud: null, vid: {}, tick: null,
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
    const go = !!V.chan && this.to().length > 0; if (this.aud && (!go || this.aud.src !== V.mic)) { this.aud.stop(); this.aud = null; } if (go && V.mic && !this.aud) this.aud = this.voice(V.mic);
    for (const k of ['cam', 'screen']) { if (this.vid[k] && (!go || this.vid[k].src !== V[k])) { this.vid[k].stop(); delete this.vid[k]; } if (go && V[k] && !this.vid[k]) this.vid[k] = this.video(k, V[k]); }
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
  got({ from, sid, d }) {
    const p = V.peers.get(from); if (!p || p.sid !== sid || p.pc.connectionState === 'connected') return; if (!p.relay) this.on(from, p); if (!p.relay) return; const bin = Uint8Array.from(atob(d.x), (c) => c.charCodeAt(0));
    if (d.k === 'a') {
      if (!p.ad || p.ad.state === 'closed') { p.ad = new AudioDecoder({ output: (a) => this.play(p, a), error: (e) => console.warn('voix', e) }); p.ad.configure({ codec: 'opus', sampleRate: +d.r || 48000, numberOfChannels: +d.c === 2 ? 2 : 1 }); }
      return p.ad.decode(new EncodedAudioChunk({ type: 'key', timestamp: +d.t || 0, data: bin }));
    }
    const x = (S.voice[V.chan] || []).find((q) => q.uid === from), id = String(d.id); if (!x || (x.cam !== id && x.screen !== id)) return; let v = p.vd[id];
    if (!v || v.dec.state === 'closed') { if (!d.key) return; const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = 16; cv.height = 9; v = p.vd[id] = { n: -1, st: cv.captureStream(), dec: null }; v.dec = new VideoDecoder({ output: (f) => { if (cv.width !== f.displayWidth || cv.height !== f.displayHeight) { cv.width = f.displayWidth; cv.height = f.displayHeight; } g.drawImage(f, 0, 0); f.close(); }, error: (e) => console.warn('image', e) }); v.dec.configure({ codec: 'vp8' }); p.streams[id] = v.st; draw.stage(); }
    // Une image perdue en route : on attend la prochaine image complète.
    if (!d.key && d.n !== v.n + 1) return; v.n = d.n; v.dec.decode(new EncodedVideoChunk({ type: d.key ? 'key' : 'delta', timestamp: +d.t || 0, data: bin }));
  },
  play(p, a) {
    if (!p.out) return a.close(); const b = actx.createBuffer(a.numberOfChannels, a.numberOfFrames, a.sampleRate); for (let c = 0; c < a.numberOfChannels; c++) a.copyTo(b.getChannelData(c), { planeIndex: c, format: 'f32-planar' }); a.close();
    const now = actx.currentTime; if (p.next < now + 0.01) p.next = now + 0.12; else if (p.next > now + 0.6) return; const s = actx.createBufferSource(); s.buffer = b; s.connect(p.out); s.start(p.next); p.next += b.duration;
  },
};
