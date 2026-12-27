'use strict';
/* Salons personnalisés : décor, règlement, porte d'entrée, galerie, page libre. */
const FONTS = ['', 'instru', 'nunito', 'atkinson', 'lora', 'mono'], FX = ['', 'neige', 'etoiles', 'bulles', 'pluie', 'lucioles', 'braises', 'petales'];
const TYPES = ['voice', 'forum', 'board', 'rules', 'door', 'gallery', 'page', 'web'], WRITE = ['text', 'thread', 'gallery'];
const hex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : ''), int = (v, a, b, z) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : z; };
module.exports = (x) => {
  const { fail, str, own, ownFile, need, can, rank, id, audit, pushSpace, access, limited, SAFE } = x;
  const pic = (v, old, uid) => { if (!v) return ''; if (old.includes(v)) return v; if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(ownFile(v, uid).type)) fail('Choisis une image (PNG, JPG, GIF ou WebP).'); return v; };
  const link = (v) => { v = str(v || '', 300, 'Lien'); return !v || /^https?:\/\/[^\s"'<>]+$/i.test(v) || /^#[a-z0-9]+$/.test(v) ? v : fail('Un lien doit commencer par https://'); };
  function deco(d, old = {}, uid) {
    if (!d || typeof d !== 'object') return null; const o = old || {}, p = [o.img, o.banner, o.icon].filter(Boolean);
    const r = { bg: hex(d.bg), to: hex(d.to), accent: hex(d.accent), img: pic(d.img, p, uid), see: int(d.see, 5, 70, 35), blur: int(d.blur, 0, 20, 0), banner: pic(d.banner, p, uid), icon: pic(d.icon, p, uid), font: FONTS.includes(d.font) ? d.font : '', fx: FX.includes(d.fx) ? d.fx : '' };
    return r.bg || r.accent || r.img || r.banner || r.icon || r.font || r.fx ? r : null;
  }
  const blocks = (l, old = [], uid) => { const had = (old || []).map((b) => b.img).filter(Boolean); return (Array.isArray(l) ? l : []).slice(0, 40).map((b) => ({ titre: { k: 'titre', t: str(b?.t || '', 120, 'Titre') }, texte: { k: 'texte', t: str(b?.t || '', 3000, 'Texte') }, image: { k: 'image', img: b?.k === 'image' ? pic(b.img, had, uid) : '', t: str(b?.t || '', 200, 'Légende') }, bouton: { k: 'bouton', t: str(b?.t || '', 60, 'Bouton'), to: b?.k === 'bouton' ? link(b.to) : '' }, trait: { k: 'trait' } })[b?.k]).filter(Boolean); };
  function gate(s, uid, d, old) {
    if (!d || typeof d !== 'object') return old || null; const role = String(d.role || '');
    if (role && role !== old?.role) { need(s, uid, 'roles'); const r = s.roles.find((y) => y.id === role && y.id !== 'all') || fail('Rôle introuvable.'); if (r.pos >= rank(s, uid)) fail('Ce rôle est égal ou supérieur au tien.'); if (r.perms.some((p) => !SAFE.includes(p))) fail('Choisis un rôle sans droits de modération.'); }
    return { label: str(d.label || '', 40, 'Bouton'), role: s.roles.some((y) => y.id === role) ? role : '', code: str(d.code || '', 40, 'Code secret'), style: ['bois', 'arche', 'neon', 'coffre'].includes(d.style) ? d.style : 'bois' };
  }
  const api = {
    TYPES, WRITE,
    apply(s, c, d, uid) {
      if (d.adult !== undefined) c.adult = !!d.adult;
      if (d.deco !== undefined) c.deco = deco(d.deco, c.deco, uid);
      if (d.intro !== undefined) c.intro = str(d.intro || '', 1000, 'Texte');
      if (c.type === 'rules' && d.rules !== undefined) c.rules = (Array.isArray(d.rules) ? d.rules : []).map((r) => str(r, 400, 'Règle')).filter(Boolean).slice(0, 40);
      if (c.type === 'page' && d.blocks !== undefined) c.blocks = blocks(d.blocks, c.blocks, uid);
      if (c.type === 'web' && d.sites !== undefined) { const l = (Array.isArray(d.sites) ? d.sites : []).slice(0, 8).map((y) => { let u = str(y?.u || '', 500, 'Adresse'); if (u && !/^[a-z]+:/i.test(u)) u = 'https://' + u; if (!/^https?:\/\/[^\s"'<>\\]+\.[^\s"'<>\\]+$/i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u)) fail('Adresse invalide. Exemple : https://exemple.fr/vote'); return { t: str(y?.t || '', 40, 'Nom'), u }; }); if (!l.length) fail("Ajoute l'adresse d'un site."); c.sites = l; }
      if (['rules', 'door'].includes(c.type) && d.gate !== undefined) c.gate = gate(s, uid, d.gate, c.gate);
    },
    /* Ferme les salons ouverts à tous : il faudra passer la porte pour les voir. */
    lock(s, c, uid) {
      need(s, uid, 'roles'); let r = s.roles.find((y) => y.id === c.gate?.role);
      if (!r) { for (const y of s.roles) if (y.pos >= 1) y.pos++; r = { id: id(), name: 'Entrés', color: '#7cc4b4', perms: [...SAFE], pos: 1, hoist: false, ment: false }; s.roles.push(r); }
      c.gate = { ...(c.gate || { label: '', code: '', style: 'bois' }), role: r.id };
      for (const y of s.channels) if (y !== c && !y.roles.length && !['door', 'rules', 'thread'].includes(y.type)) y.roles = [r.id];
      for (const m of Object.values(s.members)) if (!m.roles.includes(r.id)) m.roles.push(r.id);
      audit(s, uid, `a fermé les salons derrière la porte ${c.name}`);
    },
    view(s, c, uid) { if (!c.gate) return c; const { code, ...g } = c.gate; return { ...c, gate: { ...g, locked: !!code, ...(can(s, uid, 'channels') ? { code } : {}) } }; },
    ops: {
      'gate.pass'(d, uid, conn) {
        const f = access(d.chan, uid), c = f.c; if (!f.s || !c?.gate || !['rules', 'door'].includes(c.type)) fail('Porte introuvable.'); limited(conn, 'porte', 8, 60000);
        const m = f.s.members[uid]; if ((m.until || 0) > Date.now()) fail('Tu es muet dans ce serveur pour le moment.');
        if (c.gate.code && String(d.code || '').trim().toLowerCase() !== c.gate.code.toLowerCase()) fail('Ce n’est pas le bon code.');
        const r = f.s.roles.find((y) => y.id === c.gate.role); if (r && !r.perms.some((p) => !SAFE.includes(p)) && !m.roles.includes(r.id)) m.roles.push(r.id);
        m.passed = [...new Set([...(m.passed || []), c.id])].filter((i) => f.s.channels.some((y) => y.id === i)); pushSpace(f.s); api.onPass?.(f.s, uid, f);
      },
    },
  };
  return api;
};
