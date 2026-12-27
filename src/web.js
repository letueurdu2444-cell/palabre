'use strict';
/* Salons « Site web » : la page est isolée du reste (session à part, aucun accès à l'appli, au micro ni aux fichiers). */
const { app, session } = require('electron');
const { site } = require('./guard/mots');
const OK = { test: (u) => /^https?:\/\//i.test(u) && !site(u) }, PART = 'persist:sites';
module.exports = (tell) => {
  const ses = session.fromPartition(PART); ses.setUserAgent(ses.getUserAgent().replace(/\s(?:palabre|electron)\/\S+/gi, ''));
  ses.setPermissionRequestHandler((_w, p, cb) => cb(p === 'fullscreen')); ses.setPermissionCheckHandler((_w, p) => p === 'fullscreen');
  ses.on('will-download', (e) => { e.preventDefault(); tell('Téléchargement bloqué. Ouvre la page dans ton navigateur pour télécharger.'); });
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', (e, prefs, params) => { delete prefs.preload; Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false }); if (params.partition !== PART || !OK.test(params.src || '')) e.preventDefault(); });
    if (wc.getType() !== 'webview') return;
    const only = (e, u) => { if (!OK.test(typeof u === 'string' ? u : e.url || '')) e.preventDefault(); }; wc.on('will-navigate', only); wc.on('will-redirect', only); wc.on('will-frame-navigate', (e) => { if (!/^(https?|about|blob|data):/i.test(e.url)) e.preventDefault(); });
    wc.setWindowOpenHandler(({ url }) => { if (OK.test(url)) setImmediate(() => { if (!wc.isDestroyed()) wc.loadURL(url).catch(() => {}); }); return { action: 'deny' }; });
  });
};
