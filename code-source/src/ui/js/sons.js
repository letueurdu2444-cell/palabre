'use strict';
/* Boîte à sons : ajout (créateur du serveur seulement), découpe, lecture chez tous les participants. */
const SB = { live: new Set(), sent: new Map(), q: '', cut: null, MAXS: 15 };
const sbVol = () => store.get('sbv', 80) / 100;
const sbStop = () => { for (const a of SB.live) a.pause(); SB.live.clear(); };
function sbPlay(url, vol = 1) {
  const a = new Audio(url), out = store.get('audio', {}).out; a.sbv = vol; a.volume = Math.min(1, vol * sbVol()); if (out) a.setSinkId?.(out).catch(() => {}); SB.live.add(a);
  const end = () => { a.pause(); SB.live.delete(a); }; a.onended = end; a.onerror = end; setTimeout(end, (SB.MAXS + 2) * 1000); a.play().catch(end); return a;
}
function sbHear({ n, emoji: e, url, vol, by, chan }) {
  if (V.chan !== chan || V.deaf || S.friends[by] === 'block') return;
  if (url) { if (sbVol() > 0) sbPlay(ofChan(chan)._h.base + url, vol); } else if (Object.hasOwn(BOARD, n)) beep(BOARD[n], 0.1 * sbVol() * 1.25); else return;
  toast(`${U(by).display} : ${e ? e + ' ' : ''}${n}`);
}
const sbList = () => { const here = V.chan && spaceOf(V.chan), open = !here || here.sbx, q = slug(SB.q || ''), ok = (n) => slug(n).includes(q), g = []; for (const s of [...S.spaces].sort((a, b) => (b === here) - (a === here))) { if (!s._h?.ok || (s !== here && !open)) continue; const l = (s.sounds || []).filter((y) => ok(y.name)); if (l.length) g.push([s, l]); } return { here, open, g, base: Object.keys(BOARD).filter(ok) }; };
function sbDraw() {
  const z = $('#sbl'); if (!z) return; const { here, open, g, base } = sbList();
  z.innerHTML = g.map(([s, l]) => `<h4>${sq(s, 20)} ${esc(s.name)}</h4><div class="bd">${l.map((y) => `<button class="b" data-act="snd" data-s="${s.id}" data-f="${y.id}" title="${esc(y.name)}"><i>${esc(y.emoji)}</i><span>${esc(y.name)}</span></button>`).join('')}</div>`).join('') + (base.length ? `<h4>Sons de base</h4><div class="bd">${base.map((n) => `<button class="b" data-act="snd" data-n="${n}"><span>${n}</span></button>`).join('')}</div>` : '') + (!g.length && !base.length ? '<p class="hint">Aucun son à ce nom.</p>' : '') + (open ? '' : `<p class="hint">${esc(here.name)} n'accepte que ses propres sons.</p>`);
}
async function sbSend(el) {
  const { s: sid, f, n } = el.dataset, h = ofChan(V.chan)?._h; if (!h) return; if (n) return Net.go('voice.sound', { chan: V.chan, n });
  const s = S.spaces.find((x) => x.id === sid), y = s?.sounds.find((x) => x.id === f); if (!y) return; if (s._h === h) return Net.go('voice.sound', { chan: V.chan, space: sid, file: f });
  // Vocal hébergé sur un autre PC : on y dépose une copie du son, une seule fois.
  el.disabled = true;
  try {
    const key = h.base + f, copy = async () => { const r0 = await fetch(Net.file(f, s._h)); if (!r0.ok) throw new Error('Ce son n’est plus disponible.'); const b = await r0.blob(), r = await fetch(h.base + '/clip', { method: 'POST', headers: { Authorization: h.token, 'Content-Type': b.type }, body: b }), j = await r.json(); if (!r.ok) throw new Error(j.error); SB.sent.set(key, j.id); };
    if (!SB.sent.has(key)) await copy(); const go = () => h.req('voice.sound', { chan: V.chan, clip: SB.sent.get(key), name: y.name, emoji: y.emoji, vol: y.vol }); if ((await go())?.again) { await copy(); await go(); }
  } catch (e) { toast(e.message, 'bad'); } finally { el.disabled = false; }
}

/* ---------- Panel ---------- */
const soundsTab = (s) => `<h1>Boîte à sons</h1><div class="card sbc"><div class="row"><button class="b go" data-act="sbAdd">${ic('plus', 16)} Ajouter un son</button><small class="grow">MP3, WAV, OGG, M4A ou FLAC. Tu gardes jusqu'à ${SB.MAXS} secondes du fichier.</small></div><p class="soft">Toi seul peux ajouter ou retirer des sons. Tes membres peuvent les jouer en vocal, ici et sur leurs autres serveurs.</p><label class="sw"><input type="checkbox" id="sbx" ${s.sbx ? 'checked' : ''}><span>Accepter les sons des autres serveurs<small>Dans tes vocaux, chacun peut jouer les sons de ses autres serveurs</small></span></label></div><div class="card"><h2>Tes sons <small>${s.sounds.length} / 60</small></h2>${s.sounds.length ? `<div class="egrid snds">${s.sounds.map((y) => `<div>${btn('sbTry', 'play', 'Écouter', `data-id="${y.id}"`)}<span>${esc(y.emoji)}</span><b title="${esc(y.name)}">${esc(y.name)}</b>${btn('sbEdit', 'pencil', 'Modifier', `data-id="${y.id}"`, 'ib xs')}${btn('sbDel', 'trash-2', 'Supprimer', `data-id="${y.id}"`, 'ib xs red')}</div>`).join('')}</div>` : '<p class="hint">Pas encore de son. Ajoute le premier !</p>'}</div>`;
const sbForm = (y, len) => `<h2>${len ? 'Nouveau son' : 'Modifier le son'}</h2><form data-form="sound" data-id="${y.id || ''}">${len ? `<div class="wave" id="wave"><canvas width="900" height="140"></canvas><i></i></div><div class="row two"><label>Début <output id="sbo1"></output><input type="range" name="from" min="0" max="${Math.max(0, len - 0.3).toFixed(1)}" step="0.1" value="0"></label><label>Durée <output id="sbo2"></output><input type="range" name="dur" min="0.3" max="${Math.min(SB.MAXS, len).toFixed(1)}" step="0.1" value="${Math.min(SB.MAXS, len).toFixed(1)}"></label></div>` : ''}<div class="row"><label style="width:90px">Emoji<input name="emoji" maxlength="12" value="${esc(y.emoji || '🔊')}"></label><label class="grow">Nom<input name="name" maxlength="24" required value="${esc(y.name || '')}"></label></div><label>Volume du son<input type="range" name="vol" min="10" max="100" value="${Math.round((y.vol || 1) * 100)}"></label><div class="row end"><button type="button" class="b" data-act="sbTest">${ic('play', 15)} Écouter</button><button type="button" class="b" data-act="closeModal">Annuler</button><button class="b go">${len ? 'Ajouter' : 'Enregistrer'}</button></div></form>`;
async function sbPick(f) {
  if (f.size > 50 * 1048576) return toast('Fichier trop lourd (50 Mo maximum).', 'bad'); actx ||= new AudioContext(); let buf; try { buf = await actx.decodeAudioData(await f.arrayBuffer()); } catch { return toast('Ce fichier ne contient pas de son lisible.', 'bad'); }
  if (buf.duration < 0.1) return toast('Ce son est trop court.', 'bad'); SB.cut = { f, buf, space: P.sid }; modal(sbForm({ name: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 24) }, buf.duration), 'small');
  const cv = $('#wave canvas'), g = cv.getContext('2d'), d = buf.getChannelData(0), st = d.length / 150; g.fillStyle = getComputedStyle(cv).color; for (let i = 0; i < 150; i++) { let m = 0; for (let k = Math.floor(i * st), e = Math.min(d.length, k + Math.ceil(st)), q = Math.max(1, Math.floor(st / 200)); k < e; k += q) m = Math.max(m, Math.abs(d[k])); const h = Math.max(4, m * 130); g.fillRect(i * 6 + 1, 70 - h / 2, 4, h); }
  const F0 = $('[data-form=sound]'), up = () => { const a = +F0.from.value, max = Math.min(SB.MAXS, buf.duration - a); F0.dur.max = max.toFixed(1); const n = Math.min(+F0.dur.value, max), i = $('#wave i'), t = (v) => v.toFixed(1).replace('.', ',') + ' s'; $('#sbo1').textContent = t(a); $('#sbo2').textContent = t(n); i.style.left = (a / buf.duration) * 100 + '%'; i.style.width = (n / buf.duration) * 100 + '%'; }; F0.from.oninput = F0.dur.oninput = up; up();
}
/* Fichier gardé tel quel s'il est court et léger, sinon morceau choisi en WAV mono. */
async function sbCut(from, dur) {
  const { f, buf } = SB.cut; if (from < 0.05 && dur >= buf.duration - 0.11 && buf.duration <= SB.MAXS && f.size <= 1048576 && /^audio\//.test(f.type)) return f;
  const rate = 32000, n = Math.floor(Math.min(dur, buf.duration - from) * rate), o = new OfflineAudioContext(1, n, rate), s = o.createBufferSource(), g = o.createGain(), end = n / rate; s.buffer = buf; g.gain.setValueAtTime(1, Math.max(0, end - 0.04)); g.gain.linearRampToValueAtTime(0, end); s.connect(g).connect(o.destination); s.start(0, from);
  const d = (await o.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(44 + n * 2)), w = (p, t) => [...t].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true); return new File([v.buffer], 'son.wav', { type: 'audio/wav' });
}
Object.assign(A, {
  board(el) {
    SB.q = ''; const s = V.chan && spaceOf(V.chan), mine = s && s.owner === S.me.id;
    pop(`<div class="row"><input id="sbq" class="grow" placeholder="Chercher un son" aria-label="Chercher un son">${mine ? btn('sbGo', 'plus', 'Ajouter des sons') : ''}</div><label class="sbv">${ic('volume-2', 16)}<input type="range" id="sbv" min="0" max="100" value="${store.get('sbv', 80)}" aria-label="Volume des sons pour moi"></label><div id="sbl"></div>`, el, 'sb'); sbDraw();
    $('#sbq').oninput = (e) => { SB.q = e.target.value; sbDraw(); }; $('#sbv').oninput = (e) => { store.set('sbv', +e.target.value); for (const a of SB.live) a.volume = Math.min(1, a.sbv * sbVol()); }; const m = $('#pop').firstChild, r = el.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left + r.width / 2 - m.offsetWidth / 2, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, r.top - m.offsetHeight - 8) + 'px';
  },
  snd: (el) => sbSend(el), sbGo() { const s = spaceOf(V.chan); closePop(); if (curSpace() !== s) go(s.id); panel.open('sounds'); },
  sbAdd() { const i = document.createElement('input'); i.type = 'file'; i.accept = 'audio/*,.mp3,.wav,.ogg,.m4a,.flac'; i.id = 'sbf'; i.hidden = true; $('#sbf')?.remove(); document.body.append(i); i.onchange = () => { const f = i.files[0]; i.remove(); if (f) sbPick(f); }; i.click(); },
  sbTry(el) { sbStop(); const s = panel.space(), y = s.sounds.find((x) => x.id === el.dataset.id); sbPlay(Net.file(y.id, s._h), y.vol); },
  sbEdit(el) { const y = panel.space().sounds.find((x) => x.id === el.dataset.id); modal(sbForm(y), 'small'); },
  async sbDel(el) { const s = panel.space(), y = s.sounds.find((x) => x.id === el.dataset.id); if (y && await ask(`Supprimer le son ${y.name} ?`, 'Plus personne ne pourra le jouer.', 'Supprimer')) Net.go('sound.delete', { space: s.id, id: y.id }); },
  async sbTest() { sbStop(); const f = $('[data-form=sound]'), id = f.dataset.id, vol = f.vol.value / 100; if (id) return sbPlay(Net.file(id, panel.space()._h), vol); const u = URL.createObjectURL(await sbCut(+f.from.value, +f.dur.value)); sbPlay(u, vol); setTimeout(() => URL.revokeObjectURL(u), 20000); },
});
F.sound = async (d, f) => {
  const id = f.dataset.id, b = f.querySelector('.go'), x = { name: d.name, emoji: d.emoji, vol: d.vol / 100 }; b.disabled = true;
  try { sbStop(); if (id) await Net.req('sound.edit', { space: P.sid, id, ...x }); else { const s = S.spaces.find((y) => y.id === SB.cut.space), r = await Net.upload(await sbCut(+d.from, +d.dur), null, s._h); await Net.req('sound.add', { space: s.id, file: r.id, ...x }); } SB.cut = null; closeModal(); toast(id ? 'Enregistré.' : 'Son ajouté.'); } catch (e) { b.disabled = false; toast(e.message, 'bad'); }
};
document.addEventListener('change', (e) => { if (e.target.id === 'sbx') Net.go('sound.open', { space: P.sid, on: e.target.checked }); });
