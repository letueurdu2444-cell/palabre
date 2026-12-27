'use strict';
/* Avantages du Club, vérifiés par le serveur : sans code valable, les décorations du Club ne s'affichent pas. */
const { read } = require('../club');
const ONLY = { frame: ['orbite', 'flamme', 'pulse', 'glitch', 'galaxie', 'laurier'], name: ['reflet', 'arcenciel', 'vague', 'feu'], font: ['pacifico', 'orbitron', 'pixel', 'manuscrit', 'royal', 'bloc', 'retro', 'frisson'], ban: ['aurore', 'vagues', 'comete', 'neon', 'lave', 'confettis', 'prisme', 'pluie', 'or', 'pixels'] };
/* Objets de la boutique à cristaux : ouverts à tous, sans vérification, car les cristaux n'ont aucune valeur en argent. */
const FREE = { frame: ['cristal', 'givre', 'jade', 'grenat'], name: ['cristal', 'givre'], font: [], ban: ['geode', 'glacier', 'emeraude', 'grenat'] };
module.exports = ({ db, own, fail, space, isMember, pushUser, pushSpace, toUser, audit }) => {
  let cfg = { cle: '', annules: [] };
  const card = (uid) => { const c = own(db.users, uid)?.club; return c && c.e > Date.now() && !cfg.annules.includes(c.n) ? c : null; }, count = (s) => Object.entries(s.boosts).reduce((a, [u, n]) => a + (isMember(s, u) && card(u) ? n : 0), 0);
  const used = (uid, but) => Object.values(db.spaces).reduce((a, s) => a + (s !== but && isMember(s, uid) ? s.boosts[uid] || 0 : 0), 0);
  return {
    ONLY, card, count, setCfg: (c) => { cfg = c; },
    fx(uid, f = {}) { if (card(uid)) return f; const o = { ...f }; for (const [k, l] of Object.entries(ONLY)) if (l.includes(o[k])) o[k] = ''; return o; },
    pick(uid, k, v) { if (FREE[k].includes(v)) return v; if (!ONLY[k].includes(v)) return ''; return card(uid) ? v : fail('Cette décoration est réservée aux membres du Club.'); },
    view: (s, uid) => ({ boost: count(s), mine: card(uid) ? s.boosts[uid] || 0 : 0, abn: count(s) ? s.abn : '' }),
    ops: {
      'me.club'(d, uid) { if (!cfg.cle) fail('Le Club n’est pas encore ouvert, ou ce serveur n’a pas pu lire ses réglages.'); const o = read(d.code, cfg.cle, cfg.annules); if (!o) fail('Ce code n’est pas valable.'); if (o.u !== uid) fail('Ce code a été fait pour un autre compte.'); if (o.e < Date.now()) fail('Ce code est terminé.'); const c = db.users[uid].club; if (c?.n !== o.n && c?.e > o.e && card(uid)) fail('Ton abonnement actuel dure plus longtemps que ce code.'); db.users[uid].club = { e: o.e, b: o.b, n: o.n }; pushUser(uid); return { e: o.e, b: o.b }; },
      'boost.set'(d, uid) { const s = space(d.space), c = card(uid) || fail('Les boosts sont réservés aux membres du Club.'); if (!isMember(s, uid)) fail('Serveur introuvable.'); const n = Math.max(0, Math.min(20, Math.floor(+d.n || 0))), had = s.boosts[uid] || 0; if (n + used(uid, s) > c.b) fail(`Tu as ${c.b} boosts. Retires-en d'un autre serveur d'abord.`); if (n) s.boosts[uid] = n; else delete s.boosts[uid]; if (n > had) audit(s, uid, 'a boosté le serveur'); pushSpace(s); },
      'space.abn'(d, uid) { const s = space(d.space); if (s.owner !== uid) fail('Réservé au propriétaire du serveur.'); if (d.k && !ONLY.ban.includes(d.k)) fail('Bannière inconnue.'); if (d.k && !count(s)) fail('Il faut au moins un boost pour une bannière animée.'); s.abn = d.k || ''; pushSpace(s); },
    },
  };
};
