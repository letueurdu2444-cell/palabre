'use strict';
/*
 * Codes du Club : {compte, fin, boosts, numéro} signés par le créateur de Palabre. La clé publique est lue sur le site (club.json),
 * la clé privée ne quitte jamais le PC du créateur. Un code ne marche que pour le compte pour lequel il a été fait.
 */
const crypto = require('crypto'), PRE = 'PALABRE-', HEAD = 'palabre-club\n';
const pub = (k) => crypto.createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' });
exports.keys = () => { const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); return { pub: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), key: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64') }; };
exports.make = (key, { uid, days = 30, boosts = 4, from = Date.now() }) => { const d = Buffer.from(JSON.stringify({ u: uid, e: Math.round(from + days * 864e5), b: boosts, n: crypto.randomBytes(6).toString('hex') })), s = crypto.sign(null, Buffer.concat([Buffer.from(HEAD), d]), crypto.createPrivateKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'pkcs8' })); return PRE + d.toString('base64url') + '.' + s.toString('base64url'); };
exports.read = (code, cle, annules = []) => {
  try { const [a, b] = String(code).trim().replace(PRE, '').split('.'), d = Buffer.from(a, 'base64url'); if (!cle || !crypto.verify(null, Buffer.concat([Buffer.from(HEAD), d]), pub(cle), Buffer.from(b, 'base64url'))) return null; const o = JSON.parse(d); return /^u[a-f0-9]{26}$/.test(o.u) && Number.isFinite(o.e) && Number.isInteger(o.b) && !annules.includes(o.n) ? o : null; } catch { return null; }
};
/* Remet au propre le fichier publié sur le site. */
exports.clean = (c) => {
  const s = (v, n) => String(v ?? '').slice(0, n); c = c && typeof c === 'object' ? c : {};
  return { cle: /^[A-Za-z0-9+/=]{40,80}$/.test(c.cle || '') ? c.cle : '', lien: /^https:\/\/[^\s"'<>]+$/.test(c.lien || '') ? c.lien : '', prix: s(c.prix || '10 €', 20), jours: Math.max(1, Math.min(366, +c.jours || 30)), annules: (Array.isArray(c.annules) ? c.annules : []).map((x) => s(x, 20)).slice(0, 5000), vitrine: (Array.isArray(c.vitrine) ? c.vitrine : []).filter((v) => v && +v.until > Date.now() && /^https?:\/\/[\w.\-:[\]]+(\/h\/h[a-f0-9]{30})?$/.test(v.base || '') && /^[a-z0-9]{6,40}$/.test(v.id || '')).slice(0, 200).map((v) => ({ id: v.id, base: v.base, name: s(v.name, 40), desc: s(v.desc, 120), color: /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : '#888888', adult: !!v.adult, n: +v.n || 0, until: +v.until })) };
};
