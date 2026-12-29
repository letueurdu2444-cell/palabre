'use strict';
/*
 * Comptes : une paire de clés par personne. La clé privée est chiffrée avec le mot de passe
 * (scrypt + AES-256-GCM) et reste sur ce PC. Chaque serveur ne connaît que la clé publique.
 */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { safeStorage } = require('electron');
module.exports = (dir) => {
  // Uniquement pour les tests automatiques sous Linux, sans trousseau système.
  if (process.env.PALABRE_DATA && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);
  const open = new Map(); // webContents.id -> { file, key }
  fs.mkdirSync(dir, { recursive: true });
  const all = () => fs.readdirSync(dir).filter((f) => f.endsWith('.palabre')).flatMap((f) => { try { return [{ f, a: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }]; } catch { return []; } });
  const write = (f, a) => { const p = path.join(dir, f); fs.writeFileSync(p + '.tmp', JSON.stringify(a)); fs.renameSync(p + '.tmp', p); };
  const kdf = (pw, salt) => new Promise((ok, ko) => crypto.scrypt(pw, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => (e ? ko(e) : ok(k))));
  const seal = async (der, pw) => { const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', await kdf(pw, salt), iv); const data = Buffer.concat([c.update(der), c.final()]); return { salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }; };
  const unseal = async (b, pw) => { const g = (k) => Buffer.from(b[k], 'base64'), d = crypto.createDecipheriv('aes-256-gcm', await kdf(pw, g('salt')), g('iv')); d.setAuthTag(g('tag')); return Buffer.concat([d.update(g('data')), d.final()]); };
  const years = (b) => { const d = new Date(b + 'T00:00:00'), n = new Date(); let y = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) y--; return y; };
  const checkBirth = (b, parent) => { if (!/^\d{4}-\d\d-\d\d$/.test(b || '') || Number.isNaN(+new Date(b)) || years(b) < 3 || years(b) > 120) throw new Error('Indique ta vraie date de naissance.'); if (years(b) < 15 && !parent) throw new Error("Avant 15 ans, il faut l'accord d'un de tes parents."); return b; };
  const view = (a) => ({ club: a.club || '', known: !!a.birth, minor: a.birth ? years(a.birth) < 18 : true, name: a.name, pub: a.pub, hosts: a.hosts || [] });
  const checkPw = (p) => { if (typeof p !== 'string' || p.length < 8 || p.length > 200) throw new Error('Mot de passe : 8 caractères minimum.'); };
  const remPath = (slot) => path.join(dir, `session-${slot}.bin`);
  const remember = (slot, f, der) => { if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(remPath(slot), safeStorage.encryptString(JSON.stringify({ f, k: der.toString('base64') }))); };
  const use = (wc, f, der) => { open.set(wc, { f, key: crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' }) }); };
  const mine = (wc) => { const o = open.get(wc); if (!o) throw new Error('Connecte-toi d’abord.'); return { ...o, a: JSON.parse(fs.readFileSync(path.join(dir, o.f), 'utf8')) }; };
  const find = (name) => all().find((x) => x.a.name.toLowerCase() === String(name || '').trim().toLowerCase());
  return {
    list: () => all().map((x) => x.a.name),
    async create(wc, slot, { name, password, keep, birth, parent }) {
      name = String(name || '').trim(); if (!/^[A-Za-z0-9_.-]{2,24}$/.test(name) || name.toLowerCase() === 'tous') throw new Error('Pseudo : 2 à 24 lettres sans accent, chiffres, point, tiret ou _.');
      checkBirth(birth, parent); checkPw(password); if (find(name)) throw new Error('Ce compte existe déjà sur ce PC. Connecte-toi.');
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'), der = privateKey.export({ format: 'der', type: 'pkcs8' }), pub = publicKey.export({ format: 'der', type: 'spki' });
      const f = crypto.createHash('sha256').update(pub).digest('hex').slice(0, 24) + '.palabre', a = { v: 1, name, pub: pub.toString('base64'), key: await seal(der, password), birth, hosts: [] };
      write(f, a); use(wc, f, der); if (keep) remember(slot, f, der); return view(a);
    },
    async login(wc, slot, { name, password, keep }) {
      const x = find(name); let der; try { der = await unseal(x.a.key, String(password)); } catch { throw new Error('Pseudo ou mot de passe incorrect.'); }
      use(wc, x.f, der); if (keep) remember(slot, x.f, der); return view(x.a);
    },
    resume(wc, slot) { try { const { f, k } = JSON.parse(safeStorage.decryptString(fs.readFileSync(remPath(slot)))); const a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); use(wc, f, Buffer.from(k, 'base64')); return view(a); } catch { return null; } },
    club(wc, { code }) { const { f, a } = mine(wc); a.club = String(code || '').slice(0, 600); write(f, a); return view(a); },
    /* L'âge se donne une seule fois. */
    birth(wc, { birth, parent }) { const { f, a } = mine(wc); if (a.birth) throw new Error('Ton âge est déjà enregistré.'); a.birth = checkBirth(birth, parent); write(f, a); return view(a); },
    logout(wc, slot) { open.delete(wc); fs.rmSync(remPath(slot), { force: true }); },
    sign(wc, { server, nonce }) { const { key } = mine(wc); if (!/^[\w-]{8,80}$/.test(server) || !/^[\w-]{20,80}$/.test(nonce)) throw new Error('Demande invalide.'); return crypto.sign(null, Buffer.from(`palabre-connexion\n${server}\n${nonce}`), key).toString('base64'); },
    signnet(wc, { nonce }) { const { key } = mine(wc); if (!/^[a-f0-9]{32,80}$/.test(nonce)) throw new Error('Demande invalide.'); return crypto.sign(null, Buffer.from(`palabre-reseau\n${nonce}`), key).toString('base64'); },
    hosts(wc, list) { const { f, a } = mine(wc); a.hosts = list.slice(0, 100).map((h) => ({ base: String(h.base), id: String(h.id), ...(/^h[a-f0-9]{30}$/.test(h.relay || '') ? { relay: h.relay } : {}) })); write(f, a); },
    async password(wc, slot, { old, next }) { const { f, a } = mine(wc); let der; try { der = await unseal(a.key, String(old)); } catch { throw new Error('Mot de passe actuel incorrect.'); } checkPw(next); a.key = await seal(der, next); write(f, a); },
    lien(wc) { const { a } = mine(wc), k = a.key; return { v: 1, n: a.name, p: a.pub, k: [k.salt, k.iv, k.tag, k.data], b: a.birth, ...(a.club ? { c: a.club } : {}) }; },
    file(wc) { const { f, a } = mine(wc); return { path: path.join(dir, f), name: a.name }; },
    import(p) { const a = JSON.parse(fs.readFileSync(p, 'utf8')); if (a.v !== 1 || !/^[A-Za-z0-9_.-]{2,24}$/.test(a.name) || !a.pub || !a.key?.data) throw 0; const f = crypto.createHash('sha256').update(Buffer.from(a.pub, 'base64')).digest('hex').slice(0, 24) + '.palabre'; const same = find(a.name); if (same && same.f !== f) throw new Error('Un autre compte porte déjà ce pseudo sur ce PC.'); write(f, { v: 1, name: a.name, pub: a.pub, key: a.key, ...(/^\d{4}-\d\d-\d\d$/.test(a.birth || '') ? { birth: a.birth } : {}), ...(typeof a.club === 'string' ? { club: a.club.slice(0, 600) } : {}), hosts: Array.isArray(a.hosts) ? a.hosts : [] }); return a.name; },
  };
};
