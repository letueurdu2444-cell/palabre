'use strict';
/* Regarde une image ou quelques instants d'une vidéo et donne la probabilité d'un contenu sexuel. Rien ne sort de ce PC. */
let net = null;
async function load() {
  if (net) return net; await tf.ready(); if (!['webgl', 'cpu'].includes(tf.getBackend())) await tf.setBackend('cpu');
  const raw = atob(POIDS), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  net = await tf.loadLayersModel(tf.io.fromMemory({ modelTopology: RESEAU.modelTopology, weightSpecs: RESEAU.weightSpecs, weightData: b.buffer })); return net;
}
const cv = document.createElement('canvas'); cv.width = cv.height = 224; const cx = cv.getContext('2d', { willReadFrequently: true });
async function look(src, w, h) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, 224, 224); cx.drawImage(src, 0, 0, w, h, 0, 0, 224, 224); const m = await load(), t = tf.tidy(() => m.predict(tf.browser.fromPixels(cv).toFloat().div(255).expandDims(0))), [, hentai, , porn] = await t.data(); t.dispose(); return hentai + porn; }
async function image(buf, type) {
  const out = [];
  if (/gif|webp|png|avif/.test(type) && window.ImageDecoder && (await ImageDecoder.isTypeSupported(type))) {
    const d = new ImageDecoder({ data: buf, type }); await d.tracks.ready; const n = d.tracks.selectedTrack?.frameCount || 1; if (n > 1) await d.completed.catch(() => {}); const N = Math.max(1, d.tracks.selectedTrack?.frameCount || n), k = Math.min(6, N);
    for (let i = 0; i < k; i++) { const { image: f } = await d.decode({ frameIndex: Math.floor((i * N) / k) }); out.push(await look(f, f.displayWidth, f.displayHeight)); f.close(); } d.close(); return out;
  }
  const b = await createImageBitmap(new Blob([buf], { type })); out.push(await look(b, b.width, b.height)); b.close(); return out;
}
async function video(buf, type) {
  const v = document.createElement('video'), u = URL.createObjectURL(new Blob([buf], { type })), wait = (ev) => new Promise((ok, ko) => { const t = setTimeout(() => ko(new Error('lecture')), 6000); v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); ko(new Error('format')); }, { once: true }); });
  v.muted = true; v.preload = 'auto'; const out = [];
  try { const ready = wait('loadeddata'); v.src = u; await ready; if (!v.videoWidth) return [0]; if (!Number.isFinite(v.duration)) { const w = wait('seeked'); v.currentTime = 1e7; await w; } const len = Number.isFinite(v.duration) ? v.duration : v.currentTime || 1, k = Math.min(12, Math.max(4, Math.ceil(len / 5))); for (let i = 0; i < k; i++) { const w = wait('seeked'); v.currentTime = Math.max(0.01, (len * (i + 0.5)) / k); await w; out.push(await look(v, v.videoWidth, v.videoHeight)); } return out; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }
}
veille.job(async ({ n, buf, type }) => { try { veille.done({ n, s: await (type.startsWith('video/') ? video(buf, type) : image(buf, type)) }); } catch (e) { veille.done({ n, e: String(e.message || e) }); } });
load().then(() => veille.done({ ready: tf.getBackend() })).catch((e) => veille.done({ fail: String(e.message || e) }));
