'use strict';
/* Outils du créateur de Palabre : clé du Club, codes vendus, vitrine. Tout reste sur son PC. */
const fs = require('fs'), path = require('path'), { safeStorage } = require('electron'), club = require('./club');
module.exports = (dir) => {
  const file = path.join(dir, 'club-createur.json'), load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }, save = (o) => { fs.writeFileSync(file + '.tmp', JSON.stringify(o, null, 1)); fs.renameSync(file + '.tmp', file); return view(o); };
  const need = () => load() || (() => { throw new Error('Crée d’abord la clé du Club.'); })(), lock = (k) => (safeStorage.isEncryptionAvailable() ? { sec: safeStorage.encryptString(k).toString('base64') } : { key: k }), open = (o) => (o.sec ? safeStorage.decryptString(Buffer.from(o.sec, 'base64')) : o.key);
  const text = (o) => JSON.stringify({ cle: o.pub, lien: o.lien || '', prix: o.prix || '10 €', jours: 30, annules: o.codes.filter((c) => c.annule).map((c) => c.n), vitrine: o.vitrine.filter((v) => v.until > Date.now()) }, null, 1);
  const view = (o) => (o ? { pub: o.pub, lien: o.lien || '', prix: o.prix || '10 €', codes: o.codes.slice(-200).reverse(), vitrine: o.vitrine.filter((v) => v.until > Date.now()), text: text(o) } : null);
  return {
    state: () => view(load()),
    create() { if (load()) throw new Error('La clé existe déjà.'); const k = club.keys(); return save({ pub: k.pub, ...lock(k.key), codes: [], vitrine: [], lien: '', prix: '10 €' }); },
    set({ lien, prix }) { const o = need(); if (lien && !/^https:\/\/[^\s"'<>]+$/.test(lien)) throw new Error('Le lien de paiement doit commencer par https://'); o.lien = lien || ''; o.prix = String(prix || '10 €').slice(0, 20); return save(o); },
    code({ uid, note }) { const o = need(); uid = String(uid || '').trim(); if (!/^u[a-f0-9]{26}$/.test(uid)) throw new Error('Identifiant invalide : il commence par « u » et fait 27 caractères.'); const last = o.codes.filter((c) => c.uid === uid && !c.annule).map((c) => c.e).sort((a, b) => b - a)[0] || 0, code = club.make(open(o), { uid, from: Math.max(Date.now(), last) }), d = club.read(code, o.pub); o.codes.push({ uid, note: String(note || '').slice(0, 80), at: Date.now(), e: d.e, n: d.n, code }); return { ...save(o), code }; },
    cancel({ n }) { const o = need(), c = o.codes.find((x) => x.n === n); if (c) c.annule = !c.annule; return save(o); },
    show({ ask }) { const o = need(); let v; try { v = JSON.parse(Buffer.from(String(ask).trim().replace(/^VITRINE-/, ''), 'base64url')); } catch { throw new Error('Cette demande est illisible.'); } const c = o.codes.filter((x) => x.uid === v.uid && !x.annule && x.e > Date.now()).sort((a, b) => b.e - a.e)[0]; if (!c) throw new Error('Cette personne n’a pas de code du Club en cours.'); const w = club.clean({ vitrine: [{ ...v, until: c.e }] }).vitrine[0]; if (!w) throw new Error('Cette demande est incomplète.'); o.vitrine = [...o.vitrine.filter((x) => x.id !== w.id && x.uid !== v.uid), { ...w, uid: v.uid }]; return save(o); },
    hide({ id }) { const o = need(); o.vitrine = o.vitrine.filter((x) => x.id !== id); return save(o); },
    backup() { const o = need(); return JSON.stringify({ palabre: 'club', pub: o.pub, key: open(o), codes: o.codes, vitrine: o.vitrine, lien: o.lien, prix: o.prix }); },
    restore(t) { const o = JSON.parse(t); if (o.palabre !== 'club' || !o.key || !o.pub || !club.read(club.make(o.key, { uid: 'u' + '0'.repeat(26) }), o.pub)) throw new Error('Ce fichier n’est pas une sauvegarde du Club.'); return save({ pub: o.pub, ...lock(o.key), codes: o.codes || [], vitrine: o.vitrine || [], lien: o.lien || '', prix: o.prix || '10 €' }); },
  };
};
