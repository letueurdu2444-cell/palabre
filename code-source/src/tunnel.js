'use strict';
/*
 * Passage par le réseau Palabre : ce PC garde une connexion ouverte vers le réseau, qui y fait passer ses amis et ses membres,
 * même derrière une box. Rien d'autre que le serveur Palabre de ce PC n'est joignable par là.
 */
const crypto = require('crypto'), http = require('http'), fs = require('fs'), WebSocket = require('ws');
const T = { OPEN: 1, TEXT: 2, CLOSE: 3, REQ: 4, BODY: 5, END: 6, ACK: 7, ABORT: 8, RESP: 9 }, WIN = 8, PART = 256 * 1024;
const frame = (t, id, p = '') => { const b = Buffer.isBuffer(p) ? p : Buffer.from(p), o = Buffer.alloc(5 + b.length); o[0] = t; o.writeUInt32BE(id, 1); b.copy(o, 5); return o; };
/* Identité de ce PC sur le réseau : une paire de clés, créée une seule fois. */
exports.identity = (file) => { let k; try { k = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { const p = crypto.generateKeyPairSync('ed25519'); k = { pub: p.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), key: p.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64') }; fs.writeFileSync(file, JSON.stringify(k), { mode: 0o600 }); } return { ...k, id: 'h' + crypto.createHash('sha256').update(Buffer.from(k.pub, 'base64')).digest('hex').slice(0, 30) }; };
exports.start = ({ url, me, port, secret, onState = () => {} }) => {
  let ws = null, dead = false, ok = false, tries = 0, timer = null, beat = null; const cl = new Map(), rq = new Map(), key = crypto.createPrivateKey({ key: Buffer.from(me.key, 'base64'), format: 'der', type: 'pkcs8' });
  const send = (t, id, p) => { if (ws?.readyState === 1) ws.send(frame(t, id, p)); }, inner = (ip) => ({ 'x-palabre-ip': String(ip || ''), 'x-palabre-cle': secret });
  const clear = () => { for (const c of cl.values()) c.s.close(); cl.clear(); for (const r of rq.values()) r.q.destroy(); rq.clear(); };
  const down = (wait) => { clearInterval(beat); clear(); ws = null; if (ok) { ok = false; onState(false); } if (!dead) { clearTimeout(timer); timer = setTimeout(go, wait ?? Math.min(300000, 1500 * 2 ** tries++) * (0.8 + Math.random() * 0.4)); } };
  function on(b) {
    const t = b[0], id = b.readUInt32BE(1), p = b.subarray(5);
    if (t === T.OPEN) { const c = { s: new WebSocket(`ws://127.0.0.1:${port}`, { headers: inner(JSON.parse(p).ip) }), q: [] }; cl.set(id, c); c.s.on('open', () => { c.q.forEach((x) => c.s.send(x)); c.q = null; }); c.s.on('message', (m) => { /* Envoi saturé : on saute du son plutôt que de prendre du retard. */ if (ws?.bufferedAmount > 400000 && m.subarray(0, 18).toString() === '{"ev":"voice.son",') return; send(T.TEXT, id, m); }); c.s.on('error', () => {}); c.s.on('close', () => { if (cl.delete(id)) send(T.CLOSE, id); }); return; }
    if (t === T.TEXT) { const c = cl.get(id); if (!c) return send(T.CLOSE, id); const m = p.toString(); if (c.q) { if (c.q.length < 50) c.q.push(m); } else if (c.s.readyState === 1) c.s.send(m); return; }
    if (t === T.CLOSE) { const c = cl.get(id); cl.delete(id); c?.s.close(); return; }
    if (t === T.REQ) {
      const d = JSON.parse(p), r = { out: 0, res: null }; r.q = http.request({ host: '127.0.0.1', port, method: d.method, path: d.path, headers: { ...d.headers, ...inner(d.ip) }, agent: false }, (res) => {
        r.res = res; const len = +res.headers['content-length']; send(T.RESP, id, JSON.stringify({ status: res.statusCode, headers: res.headers, vide: d.method === 'HEAD' || len === 0 }));
        res.on('data', (c) => { for (let i = 0; i < c.length; i += PART) { send(T.BODY, id, c.subarray(i, i + PART)); r.out++; } if (r.out >= WIN) res.pause(); }); res.on('end', () => { rq.delete(id); send(T.END, id); }); res.on('error', () => {});
      }); r.q.on('error', () => { if (rq.delete(id) && !r.res) send(T.ABORT, id); }); rq.set(id, r); return;
    }
    const r = rq.get(id); if (!r) return;
    if (t === T.BODY) r.q.write(p, () => send(T.ACK, id)); else if (t === T.END) r.q.end(); else if (t === T.ACK) { if (--r.out < WIN / 2) r.res?.resume(); } else if (t === T.ABORT) { rq.delete(id); r.q.destroy(); }
  }
  function go() {
    if (dead) return; const w = new WebSocket(`${url.replace(/^http/, 'ws')}/h/${me.id}/_hote`, { handshakeTimeout: 15000, maxPayload: 32 * 1048576 }); ws = w; let alive = Date.now();
    w.on('message', (m, bin) => { alive = Date.now(); if (bin) { try { on(m); } catch (e) { console.error('[reseau]', e.message); } return; } if (String(m) === 'pong') return; const d = JSON.parse(m); if (d.nonce) w.send(JSON.stringify({ pub: me.pub, sig: crypto.sign(null, Buffer.from(`palabre-hote\n${me.id}\n${d.nonce}`), key).toString('base64') })); else if (d.ok) { ok = true; tries = 0; onState(true); } });
    beat = setInterval(() => { if (Date.now() - alive > 70000) return w.terminate(); if (w.readyState === 1) w.send('ping'); }, 30000);
    w.on('error', () => {}); w.on('close', (c) => { if (ws === w) down(c === 4000 ? 300000 : undefined); });
  }
  go(); return { get ok() { return ok; }, stop() { dead = true; clearTimeout(timer); clearInterval(beat); clear(); ws?.close(); ws = null; } };
};
exports.clean = (c, test) => { const u = String(c?.url || '').replace(/\/+$/, ''); return (test ? /^https?:\/\/[\w.:-]+$/ : /^https:\/\/[\w.-]+$/).test(u) ? u : ''; };
