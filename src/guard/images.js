'use strict';
/*
 * Vérifie les images et vidéos reçues par les serveurs hébergés ici, dans une fenêtre cachée et isolée.
 * Réponses : '' (rien à signaler), 'A' (contenu sexuel explicite), 'B' (doute), 'X' (fichier illisible).
 */
const { BrowserWindow, ipcMain } = require('electron'), path = require('path'), crypto = require('crypto');
const IDLE = 180000, seen = new Map(), wait = new Map(); let win = null, up = null, n = 0, idle = null, line = Promise.resolve();
const verdict = (s) => { const hot = s.filter((x) => x >= 0.93).length; return hot >= (s.length > 1 ? 2 : 1) ? 'A' : s.some((x) => x >= 0.7) ? 'B' : ''; };
const kind = (b, type) => {
  const h = b.subarray(0, 16).toString('latin1');
  if (h.startsWith('\x89PNG')) return 'image/png'; if (h.startsWith('\xff\xd8\xff')) return 'image/jpeg'; if (h.startsWith('GIF8')) return 'image/gif'; if (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP') return 'image/webp'; if (h.slice(4, 8) === 'ftyp') return /avif|avis/.test(h.slice(8, 12)) ? 'image/avif' : type.startsWith('audio/') ? '' : 'video/mp4'; if (h.startsWith('\x1a\x45\xdf\xa3')) return type.startsWith('audio/') ? '' : 'video/webm';
  return /^(image\/(png|jpeg|gif|webp|avif|bmp)|video\/)/.test(type) ? type : '';
};
ipcMain.on('veille', (e, d) => { if (!win || e.sender !== win.webContents) return; if (d.ready || d.fail) return d.ready ? up.ok() : up.ko(new Error(d.fail)); const w = wait.get(d.n); wait.delete(d.n); w?.(d); });
function open() {
  clearTimeout(idle); if (win) return up.p; up = {}; up.p = new Promise((ok, ko) => { up.ok = ok; up.ko = ko; }); up.p.catch(() => {});
  win = new BrowserWindow({ show: false, width: 300, height: 200, webPreferences: { preload: path.join(__dirname, 'pont.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, partition: 'veille' } });
  const me = win; me.webContents.session.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !/^(file|blob|data|devtools):/.test(r.url) })); me.webContents.on('render-process-gone', close); me.loadFile(path.join(__dirname, 'veille.html')).catch(() => {}); return up.p;
}
function close() { clearTimeout(idle); const w = win; win = null; up?.ko(new Error('arrêt')); for (const f of wait.values()) f({ e: 'arrêt' }); wait.clear(); if (w && !w.isDestroyed()) w.destroy(); }
const late = (ms) => new Promise((_, ko) => setTimeout(() => ko(new Error('trop long')), ms));
async function run(buf, type, test) {
  const t = kind(buf, type); if (!t) return ''; const k = crypto.createHash('sha256').update(buf).digest('hex'); if (seen.has(k)) return seen.get(k);
  let r; if (test && buf.includes('PALABRE-ESSAI-EXPLICITE')) r = 'A'; else try { await Promise.race([open(), late(30000)]); const i = ++n, p = new Promise((ok) => wait.set(i, ok)); win.webContents.send('job', { n: i, buf, type: t }); const d = await Promise.race([p, late(60000)]); r = d.s ? verdict(d.s) : 'X'; } catch (e) { console.error('[protection]', e.message); close(); return 'X'; }
  clearTimeout(idle); idle = setTimeout(close, IDLE); seen.set(k, r); if (seen.size > 2000) seen.delete(seen.keys().next().value); return r;
}
module.exports = { scan: (buf, type, test) => (line = line.then(() => run(buf, type, test), () => run(buf, type, test))), close };
