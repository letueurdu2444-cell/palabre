'use strict';
/* Vocal, caméra et partage d'écran : connexions directes entre participants (WebRTC). */
const V = {
  chan: null, mic: null, cam: null, screen: null, mute: store.get('mute', false), deaf: false, peers: new Map(), meters: new Map(), vol: store.get('vol', {}),
  ice: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] },

  ptt: false, smute: false,
  async getMic() {
    const p = store.get('audio', {});
    return navigator.mediaDevices.getUserMedia({ audio: { deviceId: p.mic ? { ideal: p.mic } : undefined, echoCancellation: p.echo !== false, noiseSuppression: p.noise !== false, autoGainControl: p.gain !== false } });
  },
  async join(chan) {
    if (this.chan === chan) return;
    if (this.chan) this.leave(true);
    this.chan = chan;
    try { const m = await this.getMic(); if (this.chan !== chan) return m.getTracks().forEach((t) => t.stop()); this.mic = m; this.ear(m); }
    catch { toast('Micro introuvable ou refusé : tu peux écouter, mais pas parler.', 'bad'); }
    if (this.chan !== chan) return;
    try { await Net.req('voice.join', { chan, mute: this.mute, deaf: this.deaf }); beep(SND.join); this.applyMute(); }
    catch (e) { toast(e.message, 'bad'); this.drop(); }
    this.sync(); draw.voice();
  },
  leave(silent) { if (!this.chan) return; Net.fire('voice.leave', { chan: this.chan }); this.drop(); if (!silent) beep(SND.leave); draw.voice(); },
  drop() {
    sbStop();
    for (const k of [...this.peers.keys()]) this.closePeer(k);
    for (const s of ['mic', 'cam', 'screen']) { this[s]?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this[s] = null; }
    this.unmeter(S.me?.id); this.copy?.getTracks().forEach((t) => t.stop()); this.copy = null; this.chan = null; this.smute = false; Pas.run();
  },
  state() { if (this.chan) Net.fire('voice.state', { chan: this.chan, mute: this.mute, deaf: this.deaf, cam: this.cam?.id, screen: this.screen?.id }); draw.voice(); },
  // Le vumètre écoute une copie du micro : la détection marche même quand l'envoi est coupé.
  ear(m) { this.copy?.getTracks().forEach((t) => t.stop()); this.copy = m.clone(); this.meter(S.me.id, this.copy); this.applyMute(); },
  gate() { const p = store.get('audio', {}); if (p.mode === 'ptt') return this.ptt; if (!p.gate) return true; const m = this.meters.get(S.me.id); return !!m && Date.now() < (m.pass || 0); },
  talking() { return !this.mute && !this.deaf && !this.smute && this.gate(); },
  applyMute() { const on = this.talking(); this.mic?.getAudioTracks().forEach((t) => { if (t.enabled !== on) t.enabled = on; }); },
  quiet(uid) { return this.deaf || !!(S.voice[this.chan] || []).find((p) => p.uid === uid)?.smute || S.friends[uid] === 'block'; },
  toggleMute() { if (this.deaf) this.deaf = false, this.mute = false; else this.mute = !this.mute; store.set('mute', this.mute); this.after(); },
  toggleDeaf() { this.deaf = !this.deaf; this.after(); },
  after() { this.applyMute(); for (const [u, p] of this.peers) { p.audio.muted = this.quiet(u); p.extra.muted = this.deaf; } beep(SND.mute); this.state(); },
  async toggleCam() {
    if (this.cam) return this.stopVideo('cam');
    try { const c = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }); if (!this.chan) return c.getTracks().forEach((t) => t.stop()); this.startVideo('cam', c); }
    catch { toast('Caméra introuvable ou refusée.', 'bad'); }
  },
  async shareScreen(sourceId, o = {}) {
    try {
      if (!(await desk.pickSource({ id: sourceId, audio: !!o.audio }))) throw 0;
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: +o.fps || 30 }, ...(+o.res ? { height: { max: +o.res } } : {}) }, audio: !!o.audio });
      if (!this.chan) return s.getTracks().forEach((t) => t.stop());
      this.startVideo('screen', s);
    } catch { toast("Le partage d'écran n'a pas pu démarrer.", 'bad'); }
  },
  startVideo(kind, stream) {
    this[kind] = stream; const t = stream.getVideoTracks()[0]; t.contentHint = kind === 'screen' && t.getSettings().frameRate <= 30 ? 'detail' : 'motion';
    t.onended = () => this.stopVideo(kind);
    this.state(); for (const p of this.peers.values()) for (const x of stream.getTracks()) p.send.set(x, p.pc.addTrack(x, stream));
  },
  stopVideo(kind) {
    const s = this[kind]; if (!s) return; this[kind] = null;
    for (const t of s.getTracks()) { t.onended = null; for (const p of this.peers.values()) { const x = p.send.get(t); if (x) { p.pc.removeTrack(x); p.send.delete(t); } } t.stop(); }
    this.state();
  },
  async replaceMic() {
    if (!this.chan) return;
    try {
      const m = await this.getMic(), t = m.getAudioTracks()[0], old = this.mic; this.mic = m;
      for (const p of this.peers.values()) {
        const o = old?.getAudioTracks()[0], x = o && p.send.get(o);
        if (x) { await x.replaceTrack(t); p.send.delete(o); p.send.set(t, x); } else p.send.set(t, p.pc.addTrack(t, m));
      }
      old?.getTracks().forEach((x) => x.stop()); this.ear(m);
    } catch { toast('Ce micro ne répond pas.', 'bad'); }
  },
  setOutput() { const id = store.get('audio', {}).out || ''; for (const p of this.peers.values()) { p.audio.setSinkId?.(id).catch(() => {}); p.extra.setSinkId?.(id).catch(() => {}); } },
  setVol(uid, v) { this.vol[uid] = v; store.set('vol', this.vol); const p = this.peers.get(uid); if (p) p.audio.volume = v; },

  /* Aligne les connexions sur la liste des participants envoyée par le serveur. */
  sync() {
    if (!this.chan) return;
    const list = (S.voice[this.chan] || []).filter((p) => p.uid !== S.me.id);
    const me = (S.voice[this.chan] || []).find((p) => p.uid === S.me.id); if (!me) return; if (this.smute !== !!me.smute) { this.smute = !!me.smute; toast(this.smute ? 'Un modérateur a coupé ton micro.' : 'Un modérateur a rétabli ton micro.', this.smute ? 'bad' : ''); this.applyMute(); }
    for (const [u, p] of this.peers) p.audio.muted = this.quiet(u);
    for (const [uid, p] of this.peers) { const now = list.find((x) => x.uid === uid); if (!now || now.sid !== p.sid) this.closePeer(uid); }
    for (const p of list) if (!this.peers.has(p.uid)) this.peer(p.uid, p.sid);
  },
  peer(uid, sid) {
    const pc = new RTCPeerConnection(this.ice);
    const p = { pc, sid, polite: S.me.id < uid, making: false, ignore: false, streams: {}, dir: {}, send: new Map(), audio: new Audio(), extra: new Audio() };
    p.extra.autoplay = true; p.extra.muted = this.deaf; $('#audios').append(p.extra);
    p.audio.autoplay = true; p.audio.muted = this.quiet(uid); p.audio.volume = this.vol[uid] ?? 1; $('#audios').append(p.audio);
    const out = store.get('audio', {}).out; if (out) for (const x of [p.audio, p.extra]) x.setSinkId?.(out).catch(() => {});
    this.peers.set(uid, p);
    const sig = (data) => Net.fire('voice.signal', { chan: this.chan, to: uid, data });
    pc.onicecandidate = (e) => e.candidate && sig({ ice: e.candidate.toJSON() });
    pc.onnegotiationneeded = async () => {
      // Un seul côté lance la toute première offre : deux offres croisées au départ peuvent bloquer la liaison.
      if (p.polite && !pc.remoteDescription) return;
      try { p.making = true; await pc.setLocalDescription(); sig({ sdp: pc.localDescription }); } catch (e) { console.warn(e); } finally { p.making = false; }
    };
    pc.ontrack = (e) => {
      const st = e.streams[0]; if (!st) return;
      if (e.track.kind === 'audio' && (S.voice[this.chan] || []).find((x) => x.uid === uid)?.screen === st.id) p.extra.srcObject = st; else if (e.track.kind === 'audio') { p.live = st; if (!p.relay) { p.audio.srcObject = st; this.meter(uid, st); } } else { p.dir[st.id] = st; if (!p.relay) { p.streams[st.id] = st; draw.stage(); } }
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce(); if (this.peers.get(uid) === p) Pas.state(uid, p); draw.stage(); }; Pas.watch(uid, p);
    for (const s of [this.mic, this.cam, this.screen]) if (s) for (const t of s.getTracks()) p.send.set(t, pc.addTrack(t, s));
    if (!p.polite && !this.mic) pc.addTransceiver('audio', { direction: 'recvonly' });
    return p;
  },
  async signal({ from, sid, data }) {
    if (!this.chan) return;
    let p = this.peers.get(from); if (p && p.sid !== sid) { this.closePeer(from); p = null; }
    p ||= this.peer(from, sid); const pc = p.pc;
    try {
      if (data.sdp) {
        const clash = data.sdp.type === 'offer' && (p.making || pc.signalingState !== 'stable');
        p.ignore = !p.polite && clash; if (p.ignore) return;
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') { await pc.setLocalDescription(); Net.fire('voice.signal', { chan: this.chan, to: from, data: { sdp: pc.localDescription } }); }
      } else if (data.ice) { try { await pc.addIceCandidate(data.ice); } catch (e) { if (!p.ignore) throw e; } }
    } catch (e) { console.warn('signal', e); }
  },
  closePeer(uid) { const p = this.peers.get(uid); if (!p) return; this.peers.delete(uid); Pas.close(p); p.pc.close(); p.audio.srcObject = null; p.audio.remove(); p.extra.srcObject = null; p.extra.remove(); this.unmeter(uid); },

  /* Détection de la parole */
  meter(uid, stream) {
    this.unmeter(uid); if (!stream.getAudioTracks().length) return;
    actx ||= new AudioContext(); const src = actx.createMediaStreamSource(stream), an = actx.createAnalyser(); an.fftSize = 512; src.connect(an);
    this.meters.set(uid, { src, an, buf: new Float32Array(512), hold: 0 });
    this.tick ||= setInterval(() => {
      const now = Date.now();
      for (const [u, m] of this.meters) {
        m.an.getFloatTimeDomainData(m.buf); let s = 0; for (const x of m.buf) s += x * x; m.level = Math.sqrt(s / 512);
        if (m.level > 0.012) m.hold = now + 250;
        if (u === S.me?.id) { if (m.level > (store.get('audio', {}).gate || 0) / 1000) m.pass = now + 350; this.applyMute(); }
        const on = m.hold > now && (u !== S.me?.id || this.talking()); for (const el of $$(`[data-spk="${u}"]`)) el.classList.toggle('talk', on);
      }
    }, 60);
  },
  unmeter(uid) { const m = this.meters.get(uid); if (m) { m.src.disconnect(); this.meters.delete(uid); } $$(`[data-spk="${uid}"]`).forEach((e) => e.classList.remove('talk')); },
};
