'use strict';
/*
 * Boîte à sons. Seul le propriétaire du serveur ajoute ou retire des sons ; tous les membres peuvent les jouer, y compris dans
 * le vocal d'un autre serveur. Si cet autre serveur est sur un autre PC, le son y est copié en mémoire, le temps de l'écouter.
 */
const crypto = require('crypto'), TYPES = /^audio\/(mpeg|mp3|wav|x-wav|wave|ogg|webm|mp4|x-m4a|aac|flac|x-flac)$/, MAX = 1048576, KEEP = 60 * MAX;
module.exports = ({ fail, str, space, isMember, ownFile, audit, pushSpace, limited, live, quiet, access, toUser }) => {
  const clips = new Map(); let bytes = 0;
  const owner = (d, uid) => { const s = space(d.space); if (s.owner !== uid) fail('Seul le créateur du serveur peut gérer les sons.'); return s; };
  const face = (d) => ({ name: str(d.name, 24, 'Nom', 1), emoji: /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(d.emoji || '') ? String(d.emoji).slice(0, 12) : '🔊', vol: Math.max(0.1, Math.min(1, Number(d.vol) || 1)) });
  return {
    ops: {
      'sound.add'(d, uid) {
        const s = owner(d, uid); if (s.sounds.length >= 60) fail('60 sons maximum par serveur.'); const f = ownFile(d.file, uid);
        if (!TYPES.test(f.type)) fail('Choisis un son (MP3, WAV, OGG, M4A ou FLAC).'); if (f.size > MAX) fail('Son trop lourd (1 Mo maximum).'); if (s.sounds.some((y) => y.id === d.file)) fail('Ce son est déjà là.');
        s.sounds.push({ id: d.file, ...face(d) }); audit(s, uid, `a ajouté le son ${d.name}`); pushSpace(s);
      },
      'sound.edit'(d, uid) { const s = owner(d, uid), y = s.sounds.find((z) => z.id === d.id) || fail('Son introuvable.'); Object.assign(y, face(d)); pushSpace(s); },
      'sound.delete'(d, uid) { const s = owner(d, uid), y = s.sounds.find((z) => z.id === d.id) || fail('Son introuvable.'); s.sounds = s.sounds.filter((z) => z !== y); audit(s, uid, `a supprimé le son ${y.name}`); pushSpace(s); },
      'sound.open'(d, uid) { const s = owner(d, uid); s.sbx = !!d.on; pushSpace(s); },
      'voice.sound'(d, uid, c) {
        limited(c, 'son', 6, 10000); const l = live(uid); if (!l || l.p.sid !== c.sid) fail('Rejoins un vocal d’abord.');
        const here = access(l.cid, uid).s; if (l.p.smute || (here && quiet(here, uid))) fail('Tu ne peux pas jouer de son pour le moment.'); let o;
        if (d.file) {
          const s = space(d.space); if (!isMember(s, uid)) fail('Serveur introuvable.'); const y = s.sounds.find((z) => z.id === d.file) || fail('Ce son n’existe plus.');
          if (here && here !== s && !here.sbx) fail('Ce serveur n’accepte que ses propres sons.'); o = { n: y.name, emoji: y.emoji, vol: y.vol, url: '/f/' + y.id };
        } else if (d.clip) { if (here && !here.sbx) fail('Ce serveur n’accepte que ses propres sons.'); if (!clips.has(d.clip)) return { again: true }; const f = face(d); o = { n: f.name, emoji: f.emoji, vol: f.vol, url: '/c/' + d.clip }; } else o = { n: String(d.n || '').slice(0, 20) };
        for (const u of l.m.keys()) toUser(u, 'sound', { ...o, by: uid, chan: l.cid }); return null;
      },
    },
    /* Copie temporaire d'un son venu d'un serveur hébergé ailleurs */
    put(uid, type, req, done) {
      if (!live(uid)) return done(403, 'Rejoins un vocal d’abord.'); if (!TYPES.test(type)) return done(415, 'Format de son refusé.');
      const parts = []; let n = 0, dead = false; req.on('data', (b) => { if (dead) return; n += b.length; if (n > MAX) { dead = true; done(413, 'Son trop lourd (1 Mo maximum).'); req.destroy(); } else parts.push(b); });
      req.on('end', () => { if (dead) return; const buf = Buffer.concat(parts), k = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32); if (!clips.has(k)) { clips.set(k, { buf, type }); bytes += n; for (const [o, v] of clips) { if (bytes <= KEEP) break; clips.delete(o); bytes -= v.buf.length; } } done(200, k); });
    },
    get: (k) => clips.get(k),
  };
};
