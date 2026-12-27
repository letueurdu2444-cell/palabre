'use strict';
/* Découverte des serveurs Palabre du réseau local : question en diffusion UDP, réponse des hôtes. */
const dgram = require('dgram');
const PORT = 47800, ASK = 'PALABRE?1';
exports.answer = (get) => {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  s.on('error', () => { try { s.close(); } catch { /* déjà fermé */ } });
  s.on('message', (m, r) => { if (m.toString() !== ASK) return; const d = get(); if (!d) return; const b = Buffer.from(JSON.stringify(d)); if (b.length < 8000) s.send(b, r.port, r.address); });
  s.bind(PORT); return s;
};
exports.search = (targets) => new Promise((ok) => {
  const out = new Map(), s = dgram.createSocket('udp4');
  const end = () => { try { s.close(); } catch { /* déjà fermé */ } ok([...out.values()]); };
  s.on('error', end);
  s.on('message', (m, r) => { try { const d = JSON.parse(m); if (/^[a-f0-9]{8,64}$/.test(d.id) && Number.isInteger(d.port) && Array.isArray(d.spaces)) out.set(d.id, { id: d.id, base: `http://${r.address}:${d.port}`, spaces: d.spaces.slice(0, 8).map((x) => ({ id: String(x.id), name: String(x.name).slice(0, 40), desc: String(x.desc || '').slice(0, 120), color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#888888', n: Number(x.n) || 0, adult: !!x.adult, boost: Math.max(0, Math.min(99, Number(x.boost) || 0)) })) }); } catch { /* réponse illisible */ } });
  s.bind(0, () => { s.setBroadcast(true); for (const t of targets) s.send(ASK, PORT, t, () => {}); setTimeout(end, 1200); });
});
