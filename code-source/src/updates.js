'use strict';
/*
 * Mises à jour automatiques. L'adresse est écrite dans l'installateur au moment où GitHub le fabrique.
 * Le fichier téléchargé est contrôlé (sha512) avant d'être installé.
 */
module.exports = (updater, tell, { first = 4000, every = 15 * 60e3 } = {}) => {
  const st = { can: true, step: 'idle', version: null, notes: [], pc: 0, error: null };
  const set = (o) => { Object.assign(st, o); tell({ ...st }); };
  updater.autoDownload = true; updater.autoInstallOnAppQuit = true; updater.allowDowngrade = false; updater.logger = null;
  // Les notes arrivent en HTML : on n'en garde que le texte, ligne par ligne.
  const lines = (n) => String(Array.isArray(n) ? n[0]?.note : n || '').replace(/<\/(?:li|p|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[k])).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => l.slice(0, 200));
  updater.on('checking-for-update', () => st.step !== 'ready' && set({ step: 'check', error: null }));
  updater.on('update-available', (i) => st.step !== 'ready' && set({ step: 'load', version: i.version, notes: lines(i.releaseNotes), pc: 0 }));
  updater.on('update-not-available', () => st.step !== 'ready' && set({ step: 'latest' }));
  updater.on('download-progress', (p) => { const pc = Math.floor(p.percent); if (pc !== st.pc) set({ step: 'load', pc }); });
  updater.on('update-downloaded', (i) => set({ step: 'ready', version: i.version, pc: 100 }));
  updater.on('error', (e) => { console.error('[mise à jour]', e.message); if (st.step !== 'ready') set({ step: 'error', error: 'La vérification a échoué. Palabre réessaiera tout seul.' }); });
  let last = 0;
  const check = async (gentle) => { if (gentle === true && Date.now() - last < 5 * 60e3) return; last = Date.now(); if (['check', 'load', 'ready'].includes(st.step)) return; try { await updater.checkForUpdates(); } catch { /* déjà signalé par l'évènement « error » */ } };
  setTimeout(check, first); const t = setInterval(check, every); t.unref?.();
  return { state: () => ({ ...st }), check };
};
