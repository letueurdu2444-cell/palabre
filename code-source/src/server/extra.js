'use strict';
/* Fonctions complémentaires : amis, groupes, fils, événements, emojis, modération fine, webhooks. */
const crypto = require('crypto');
module.exports = (x) => {
  const { db, fail, str, id, own, vUser, toUser, toChan, space, can, need, outrank, isMember, audit, label, pushSpace, pushVoice, access, getMsg, post, contacts, ownFile, voice, findChan, seesChan, canWrite, conns, save, vMsg, dropFiles, unread, limited } = x;
  const rel = (a) => (db.friends[a] ||= {});
  const vFriends = (uid) => ({ map: rel(uid), users: Object.keys(rel(uid)).map(vUser) });
  const pushFriends = (...l) => l.forEach((u) => toUser(u, 'friends', vFriends(u)));
  const vDm = (d) => ({ ...d, last: (db.messages[d.id] || []).at(-1)?.at || d.created });
  const pushDm = (d) => { const users = d.users.map(vUser); d.users.forEach((u) => toUser(u, 'dm', { dm: vDm(d), users })); };
  const group = (d, uid) => { const g = own(db.dms, d.id); return g && g.group && g.users.includes(uid) ? g : fail('Groupe introuvable.'); };
  const image = (fid, uid, max = 8 * 1048576) => { const f = ownFile(fid, uid); if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(f.type)) fail('Choisis une image (PNG, JPG, GIF ou WebP).'); if (f.size > max) fail(`Image trop lourde (${Math.round(max / 1024)} Ko maximum).`); return fid; };
  const live = (uid) => { for (const [cid, m] of voice) if (m.has(uid)) return { cid, m, p: m.get(uid) }; return null; };

  const ops = {
    /* Amis */
    'friend.add'(d, uid, c) {
      limited(c, 'ami', 20, 60000);
      const name = str(d.name || '', 32, 'Pseudo', 2).replace(/^@/, '').toLowerCase();
      const t = d.user ? own(db.users, d.user) : Object.values(db.users).find((u) => u.name === name);
      if (!t) fail('Personne ne porte ce pseudo ici.');
      if (t.id === uid) fail("Tu ne peux pas t'ajouter toi-même.");
      const mine = rel(uid)[t.id], his = rel(t.id)[uid];
      if (mine === 'friend') fail('Vous êtes déjà amis.');
      if (mine === 'block') fail('Débloque cette personne d’abord.');
      if (his === 'block' || t.priv?.fr === false) fail("Cette personne n'accepte pas les demandes d'ami.");
      if (his === 'out') { rel(uid)[t.id] = rel(t.id)[uid] = 'friend'; } else { rel(uid)[t.id] = 'out'; rel(t.id)[uid] = 'in'; }
      pushFriends(uid, t.id); return { state: rel(uid)[t.id], display: t.display };
    },
    'friend.accept'(d, uid) { if (own(rel(uid), d.user) !== 'in') fail('Demande introuvable.'); rel(uid)[d.user] = 'friend'; rel(d.user)[uid] = 'friend'; pushFriends(uid, d.user); },
    'friend.remove'(d, uid) { if (!own(rel(uid), d.user)) return; const b = rel(uid)[d.user] === 'block'; delete rel(uid)[d.user]; if (!b && rel(d.user)[uid] !== 'block') delete rel(d.user)[uid]; pushFriends(uid, d.user); },
    'friend.block'(d, uid) { if (d.user === uid || !own(db.users, d.user)) fail('Personne introuvable.'); rel(uid)[d.user] = 'block'; if (rel(d.user)[uid] !== 'block') delete rel(d.user)[uid]; pushFriends(uid, d.user); },

    /* Groupes privés */
    'group.create'(d, uid) {
      const users = [...new Set([uid, ...(Array.isArray(d.users) ? d.users : [])])], ok = contacts(uid);
      if (users.length < 3 || users.length > 25) fail('Choisis entre 2 et 24 personnes.');
      if (users.some((u) => !ok.has(u) || own(rel(u), uid) === 'block')) fail('Une de ces personnes ne peut pas être ajoutée.');
      const g = { id: id(), group: true, owner: uid, name: str(d.name || '', 40), users, created: Date.now() }; db.dms[g.id] = g; pushDm(g); return { id: g.id };
    },
    'group.update'(d, uid) { const g = group(d, uid); if (d.name !== undefined) g.name = str(d.name, 40, 'Nom'); if (d.add) { if (!contacts(uid).has(d.add) || own(rel(d.add), uid) === 'block') fail('Cette personne ne peut pas être ajoutée.'); if (g.users.length >= 25) fail('Le groupe est plein.'); if (!g.users.includes(d.add)) g.users.push(d.add); } pushDm(g); },
    'group.leave'(d, uid) {
      const g = group(d, uid), who = d.user && d.user !== uid ? (g.owner === uid ? d.user : fail('Seul le créateur peut retirer quelqu’un.')) : uid;
      g.users = g.users.filter((u) => u !== who); toUser(who, 'dm.gone', { id: g.id });
      const l = live(who); if (l?.cid === g.id) { l.m.delete(who); toUser(who, 'voice.kick', { chan: g.id }); pushVoice(g.id); }
      if (!g.users.length) { (db.messages[g.id] || []).forEach(dropFiles); delete db.dms[g.id]; delete db.messages[g.id]; } else { if (g.owner === who) g.owner = g.users[0]; pushDm(g); }
    },

    /* Fils et posts de forum */
    'thread.create'(d, uid) {
      const f = access(d.chan, uid); if (!f.s || !['text', 'forum'].includes(f.c.type)) fail('Impossible de créer un fil ici.');
      if (!canWrite(f.s, f.c, uid)) fail('Tu ne peux pas écrire ici.');
      if (f.s.channels.filter((c) => c.type === 'thread').length >= 1000) fail('Nombre maximum de fils atteint.');
      const t = { id: id(), type: 'thread', parent: f.c.id, name: str(d.name, 60, 'Titre', 1), by: uid, at: Date.now(), cat: '', topic: '', roles: [], write: [], slow: 0, limit: 0 };
      if (d.id) { const { m } = getMsg({ chan: d.chan, id: d.id }, uid); if (m.thread && findChan(m.thread)) return { id: m.thread }; m.thread = t.id; f.s.channels.push(t); toChan(f, 'msg.up', vMsg(m)); } else f.s.channels.push(t);
      pushSpace(f.s);
      if (d.text) { x.moderate(f.s, uid, d.text); post({ chan: t.id, by: uid, text: str(d.text, 4000, 'Message'), mentions: [] }, { s: f.s, c: t }); }
      return { id: t.id };
    },
    'thread.delete'(d, uid) { const f = access(d.chan, uid); if (f.c?.type !== 'thread') fail('Fil introuvable.'); if (f.c.by !== uid) need(f.s, uid, 'channels'); x.removeChan(f.s, f.c); audit(f.s, uid, `a supprimé le fil ${f.c.name}`); pushSpace(f.s); },

    /* Modération */
    'member.timeout'(d, uid) {
      const s = space(d.space); need(s, uid, 'timeout'); const m = own(s.members, d.user) || fail('Membre introuvable.'); outrank(s, uid, d.user);
      const min = Math.max(0, Math.min(40320, Number(d.minutes) || 0)); m.until = min ? Date.now() + min * 60000 : 0;
      if (min) { const l = live(d.user); if (l && findChan(l.cid)?.s === s) { l.m.delete(d.user); toUser(d.user, 'voice.kick', { chan: l.cid }); pushVoice(l.cid); } }
      audit(s, uid, min ? `a rendu ${label(d.user)} muet pour ${min} min` : `a rendu la parole à ${label(d.user)}`); pushSpace(s);
    },
    'member.nick'(d, uid) { const s = space(d.space), m = own(s.members, d.user) || fail('Membre introuvable.'); if (!isMember(s, uid)) fail('Serveur introuvable.'); if (d.user !== uid) { need(s, uid, 'nick'); outrank(s, uid, d.user); } m.nick = str(d.nick || '', 32, 'Surnom'); pushSpace(s); },
    'voice.mod'(d, uid) {
      const l = live(d.user) || fail("Cette personne n'est plus en vocal."), f = findChan(l.cid); if (!f.s) fail('Action impossible ici.'); need(f.s, uid, 'vmod'); if (d.user !== uid) outrank(f.s, uid, d.user);
      if (d.act === 'mute') { l.p.smute = !l.p.smute; pushVoice(l.cid); } else if (d.act === 'kick') { l.m.delete(d.user); toUser(d.user, 'voice.kick', { chan: l.cid }); pushVoice(l.cid); } else if (d.act === 'move') { const c = f.s.channels.find((y) => y.id === d.to && y.type === 'voice') || fail('Salon introuvable.'); if (!seesChan(f.s, c, d.user)) fail("Cette personne n'a pas accès à ce salon."); for (const o of conns.get(d.user) || []) if (o.sid === l.p.sid) x.toConn(o, 'voice.go', { chan: c.id }); } else fail('Action inconnue.');
      audit(f.s, uid, `${{ mute: l.p.smute ? 'a coupé le micro de' : 'a rendu le micro à', kick: 'a déconnecté du vocal', move: 'a déplacé en vocal' }[d.act]} ${label(d.user)}`);
    },
    'voice.sound'(d, uid, c) { limited(c, 'son', 6, 10000); const l = live(uid); if (!l || l.p.sid !== c.sid) fail('Rejoins un vocal d’abord.'); const n = String(d.n || '').slice(0, 20); for (const u of l.m.keys()) toUser(u, 'sound', { n, by: uid, chan: l.cid }); return null; },
    'automod.set'(d, uid) { const s = space(d.space); need(s, uid, 'space'); s.mod = { words: (Array.isArray(d.words) ? d.words : []).map((w) => str(w, 40, 'Mot').toLowerCase()).filter(Boolean).slice(0, 200), links: !!d.links, ments: Math.max(0, Math.min(50, Math.floor(Number(d.ments) || 0))) }; audit(s, uid, "a modifié l'AutoMod"); pushSpace(s); },

    /* Emojis, stickers, images du serveur */
    'emoji.add'(d, uid) {
      const s = space(d.space); need(s, uid, 'emojis'); if (s.emojis.length >= 300) fail('Nombre maximum atteint.');
      const name = str(d.name, 24, 'Nom', 2).toLowerCase(); if (!/^[a-z0-9_]+$/.test(name)) fail('Nom : lettres sans accent, chiffres et _ uniquement.');
      if (s.emojis.some((e) => e.name === name)) fail('Ce nom est déjà utilisé.');
      s.emojis.push({ id: image(d.file, uid, 1048576), name, kind: d.kind === 'sticker' ? 'sticker' : 'emoji', by: uid }); audit(s, uid, `a ajouté :${name}:`); pushSpace(s);
    },
    'emoji.delete'(d, uid) { const s = space(d.space); need(s, uid, 'emojis'); const e = s.emojis.find((y) => y.id === d.id) || fail('Emoji introuvable.'); s.emojis = s.emojis.filter((y) => y !== e); audit(s, uid, `a supprimé :${e.name}:`); pushSpace(s); },
    'space.images'(d, uid) { const s = space(d.space); need(s, uid, 'space'); for (const k of ['icon', 'banner']) if (d[k] !== undefined) s[k] = d[k] ? image(d[k], uid) : null; pushSpace(s); },
    'space.owner'(d, uid) { const s = space(d.space); if (s.owner !== uid) fail('Seul le propriétaire peut faire ça.'); if (!isMember(s, d.user)) fail('Membre introuvable.'); s.owner = d.user; audit(s, uid, `a donné la propriété à ${label(d.user)}`); pushSpace(s); },
    discover(_d, uid) { return Object.values(db.spaces).filter((s) => s.public).map((s) => ({ id: s.id, name: s.name, desc: s.desc, color: s.color, icon: s.icon, banner: s.banner, slogan: s.slogan, tags: s.tags, bnr: s.bnr, games: s.games, bpos: s.bpos, c2: s.c2, on: Object.keys(s.members).filter((u) => vUser(u).status !== 'offline').length, n: Object.keys(s.members).length, member: isMember(s, uid) })); },

    /* Événements */
    'event.create'(d, uid) { const s = space(d.space); need(s, uid, 'events'); const at = Number(d.at); if (!(at > Date.now())) fail('Choisis une date à venir.'); if (s.events.length >= 100) fail('Trop d’événements.'); s.events.push({ id: id(), name: str(d.name, 80, 'Nom', 1), desc: str(d.desc || '', 500), place: str(d.place || '', 80), at, by: uid, going: [uid] }); s.events.sort((a, b) => a.at - b.at); audit(s, uid, `a créé l'événement ${d.name}`); pushSpace(s); },
    'event.delete'(d, uid) { const s = space(d.space), e = s.events.find((y) => y.id === d.id) || fail('Événement introuvable.'); if (e.by !== uid || !isMember(s, uid)) need(s, uid, 'events'); s.events = s.events.filter((y) => y !== e); pushSpace(s); },
    'event.go'(d, uid) { const s = space(d.space); if (!isMember(s, uid)) fail('Serveur introuvable.'); const e = s.events.find((y) => y.id === d.id) || fail('Événement introuvable.'); e.going = e.going.includes(uid) ? e.going.filter((u) => u !== uid) : [...e.going, uid]; pushSpace(s); },

    /* Webhooks */
    'hook.create'(d, uid) { const s = space(d.space); need(s, uid, 'hooks'); const c = s.channels.find((y) => y.id === d.chan && y.type === 'text' && seesChan(s, y, uid)) || fail('Choisis un salon texte.'); const h = { id: id(), token: crypto.randomBytes(24).toString('hex'), space: s.id, chan: c.id, name: str(d.name, 32, 'Nom', 1), by: uid }; db.hooks[h.id] = h; audit(s, uid, `a créé le webhook ${h.name}`); return h; },
    'hook.list'(d, uid) { const s = space(d.space); need(s, uid, 'hooks'); return Object.values(db.hooks).filter((h) => h.space === s.id); },
    'hook.delete'(d, uid) { const s = space(d.space); need(s, uid, 'hooks'); const h = own(db.hooks, d.id); if (h?.space === s.id) { delete db.hooks[h.id]; audit(s, uid, `a supprimé le webhook ${h.name}`); } },

    unread(d, uid) { const { m } = getMsg(d, uid); (db.read[uid] ||= {})[d.chan] = m.at - 1; toUser(uid, 'unread', { chan: d.chan, u: unread(uid)[d.chan] || null }); },
  };
  const hookHits = new Map();
  function hook(hid, token, body) {
    const h = own(db.hooks, hid); if (!h || h.token.length !== token.length || !crypto.timingSafeEqual(Buffer.from(h.token), Buffer.from(token))) return 404;
    const f = findChan(h.chan); if (!f) return 404;
    const now = Date.now(), l = (hookHits.get(hid) || []).filter((t) => now - t < 60000); if (l.length >= 30) return 429; l.push(now); hookHits.set(hid, l);
    try { post({ chan: h.chan, by: 'hook-' + h.id, as: str(String(body.username || h.name), 32), text: str(body.content, 4000, 'Message', 1), mentions: [] }, f); return 204; } catch { return 400; }
  }
  const tick = setInterval(() => { for (const s of Object.values(db.spaces)) for (const e of s.events) if (!e.told && e.at <= Date.now()) { e.told = true; save(); if (Date.now() - e.at < 600000) e.going.forEach((u) => isMember(s, u) && toUser(u, 'event.start', { space: s.id, name: e.name })); } }, 10000);
  return { ops, vFriends, vDm, pushDm, hook, stop: () => clearInterval(tick) };
};
