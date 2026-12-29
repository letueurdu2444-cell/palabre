'use strict';
/* Conversation : liste, envoi, réactions, sondages, recherche. */
const EMO = {
  Souvent: '👍 ❤️ 😂 🔥 🎉 😮 😢 🙏 👀 ✅ ❌ 💯', Visages: '😀 😁 😅 🤣 🙂 😉 😊 😇 🥰 😍 😘 😋 😜 🤪 🤨 🧐 🤓 😎 🥳 😏 😒 😞 😔 😕 😣 😩 🥺 😭 😤 😠 😡 🤬 🤯 😳 🥶 😱 😰 🤗 🤔 🤭 🤫 😶 😐 🙄 😴 🤤 🤢 🤮 🤧 😷 🤒 🥴 🤠 😈 👻 💀 🤡 👽 🤖',
  Gestes: '👋 🤚 ✋ 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 👎 ✊ 👊 👏 🙌 🫶 🤝 💪 🧠 👁️ 🫡', Objets: '🎮 🕹️ 🎧 🎤 🎵 🎬 📷 💻 📱 ⌨️ 🖥️ 💡 🔔 📌 📎 🔒 🔑 🛠️ ⚙️ 🚀 ⭐ 🌙 ☀️ 🌈 ⚡ ❄️ 💧 🏆 🥇 ⚽ 🏀 🎯 🎲 🎁 🍕 🍔 🍟 🍣 🍺 ☕ 🍪 🎂 🐶 🐱 🐸 🦊 🐻 🦄 🌹 🌲',
  Cœurs: '🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💖 💘 ❓ ❗ ⚠️ 🚫 💤 💬 ♻️ 🆗 🆕',
};
let compose = { files: [], reply: null, edit: null };
/* Les présents : quelques visages en tête de salon, la liste complète au clic. */
const faces = (s) => { const on = Object.keys(s.members).filter((u) => U(u).status !== 'offline'); return `<button class="faces ${S.members ? 'lit' : ''}" data-act="members" title="Voir les membres" aria-label="${plural(on.length, 'personne')} en ligne, voir les membres">${on.slice(0, 4).map((u) => av({ ...U(u), id: '', fx: {} }, 26)).join('')}<b>${on.length}</b></button>`; };
const chat = {
  cid: null,
  open(c) {
    this.cid = c.id; compose = { files: [], reply: null, edit: null };
    const s = curSpace(), ok = canWrite(s, c);
    $('#main').innerHTML = `<div class="mhead" id="mhead"></div><div id="dmcall"></div><div id="msgs" class="msgs" tabindex="-1"></div><button id="tolast" data-act="toLast" hidden>${ic('arrow-down', 15)} Derniers messages</button><div class="foot"><div id="ctx"></div><div id="files"></div>${ok ? `<div class="comp">${!s || can(s, 'files') ? btn('attach', 'paperclip', 'Joindre un fichier') : ''}<textarea id="box" rows="1" maxlength="4000" placeholder="Écrire ${c.type === 'dm' ? 'à ' + esc(c.name) : 'dans ' + esc(c.name)}" aria-label="Message"></textarea>${btn('rec', 'mic', 'Message vocal')}${btn('later', 'alarm-clock', 'Programmer un message')}${btn('poll', 'list-checks', 'Créer un sondage')}${s?.emojis.some((e) => e.kind === 'sticker') ? btn('stickers', 'sticker', 'Stickers') : ''}${btn('emoBox', 'smile', 'Emoji')}${btn('send', 'send-horizontal', 'Envoyer', '', 'ib send')}</div>` : `<div class="comp locked">${s && muted(s) ? 'Tu es muet jusqu’au ' + when(s.members[S.me.id].until) + '.' : 'Tu ne peux pas écrire dans ce salon.'}</div>`}<div class="under"><div id="typing"></div>${c.slow ? `<small>${ic('timer', 13)} Mode lent : ${c.slow} s</small>` : ''}</div></div><input type="file" id="pick" multiple hidden>`;
    this.head();
    const box = $('#box'); if (box) { box.value = S.drafts[c.id] || ''; this.grow(); box.focus(); }
    $('#msgs').addEventListener('scroll', () => this.onScroll()); $('#pick').onchange = (e) => { this.add([...e.target.files]); e.target.value = ''; };
    const m = S.msgs[c.id]; if (m) { this.list(true); this.read(); } else { $('#msgs').innerHTML = '<p class="hint mid">Chargement…</p>'; this.load(c.id); }
    this.typing();
  },
  head() {
    const c = chanOf(this.cid), s = curSpace(), h = $('#mhead'); if (!c || !h) return;
    const dm = c.type === 'dm', g = c.dm?.group, u = dm && U(peerOf(c.dm)), th = c.type === 'thread' && chanOf(c.parent), call = dm && S.voice[c.id]?.length;
    h.innerHTML = `${dm ? dmIcon(c.dm, 28, true) : th ? `<button class="crumb" data-act="chan" data-id="${th.id}">${ic(KIND[th.type])} ${esc(th.name)}</button>${ic('chevron-right', 15)}` : chIcon(c)}<h1>${esc(c.name)}</h1><span class="topic" title="${esc(c.topic)}">${esc(dm ? (g ? plural(c.dm.users.length, 'membre') : u.custom) : c.topic)}</span>${dm && V.chan !== c.id ? btn('joinVoice', 'phone', call ? "Rejoindre l'appel" : 'Appeler', `data-id="${c.id}"`) : ''}${g ? btn('groupName', 'pencil', 'Renommer le groupe') + btn('members', 'users', 'Afficher les membres', '', 'ib ' + (S.members ? 'lit' : '')) : ''}${s && c.type === 'text' ? btn('notifMenu', 'bell', 'Notifications du salon', `data-id="${c.id}"`) : ''}${btn('pins', 'pin', 'Messages épinglés')}${s ? btn('search', 'search', "Chercher dans le serveur") + faces(s) : ''}`;
    const z = $('#dmcall'); if (!z) return;
    if (call) { if (!$('#stage')) z.innerHTML = `<div id="stage" data-chan="${c.id}"></div><div id="vbar"></div>`; draw.stage(); } else z.innerHTML = '';
  },
  async load(cid, before) {
    try {
      const r = await Net.req('msg.list', { chan: cid, before }); { const h = ofChan(cid)?._h; if (h) r.users.forEach((u) => { if (!S.users.has(u.id)) setUser(u, h); }); }
      const m = (S.msgs[cid] ||= { list: [], done: false }); const seen = new Set(m.list.map((x) => x.id));
      m.list = [...r.list.filter((x) => !seen.has(x.id)), ...m.list]; m.done = r.done;
      if (this.cid !== cid || !$('#msgs')) return;
      if (before) { const b = $('#msgs'), h = b.scrollHeight - b.scrollTop; this.list(); b.scrollTop = b.scrollHeight - h; } else { this.list(true); this.read(); }
    } catch (e) { if (this.cid === cid && $('#msgs')) $('#msgs').innerHTML = `<p class="hint mid">${esc(e.message)}</p>`; }
  },
  list(bottom) {
    const b = $('#msgs'), m = S.msgs[this.cid]; if (!b || !m) return; const c = chanOf(this.cid), top = b.scrollTop;
    let h = m.done ? `<div class="begin"><h2>${esc(c.name)}</h2><p>${c.type === 'dm' ? 'Le début de votre conversation privée.' : 'Le tout début de ce salon.'}</p>${c.intro ? `<div class="tx intro">${md(c.intro, S.me.id)}</div>` : ''}</div>` : '<p class="hint mid">Remonte pour charger la suite</p>';
    m.list.forEach((x, i) => { h += this.html(x, m.list[i - 1]); }); b.innerHTML = h;
    if (bottom) { b.scrollTop = b.scrollHeight; $$('img', b).forEach((i) => { if (!i.complete) i.addEventListener('load', () => { if (this.stick) b.scrollTop = b.scrollHeight; }); }); this.stick = true; } else b.scrollTop = top;
  },
  html(m, prev) {
    const s = curSpace(), H = ofChan(m.chan)?._h, u = m.as ? { id: m.by, display: m.as, color: m.face?.color || '#7c8f8a', face: m.face, _h: H, status: '' } : { ...U(m.by), display: nm(s, m.by) }, nd = !prev || dayKey(prev.at) !== dayKey(m.at); const sep = nd ? `<div class="day"><span>${dayName(m.at)}</span></div>` : '';
    if (m.system === 'level') return `${sep}<div class="sys" data-m="${m.id}">${ic('trophy', 15)} <b>${esc(u.display)}</b> passe au niveau ${m.lvl} !</div>`;
    if (m.system) return `${sep}<div class="sys" data-m="${m.id}">${ic('door-open', 15)} ${m.text ? `<span>${md(m.text.replaceAll('{membre}', '**' + u.display + '**'), S.me.id)}</span>` : `<b>${esc(u.display)}</b> vient d'arriver.`} <time>${hm(m.at)}</time></div>`;
    const join = !nd && prev && !prev.system && prev.by === m.by && prev.as === m.as && m.at - prev.at < 420000 && !m.reply, me = S.me.id;
    const hit = m.mentions?.includes(me), meId = me;
    const big = !m.files.length && /^(?:\p{Extended_Pictographic}[\uFE0F\u200D\p{Emoji_Modifier}]*\s*){1,4}$/u.test(m.text);
    const rx = Object.entries(m.reactions).map(([e, l]) => `<button class="rx ${l.includes(me) ? 'on' : ''}" data-act="react" data-e="${esc(e)}" title="${esc(e + ' ' + l.map((x) => nm(s, x)).join(', '))}">${/^:\w+:$/.test(e) && emoji(e.slice(1, -1)) ? `<img class="em" src="${esc(emoji(e.slice(1, -1)))}" alt="${esc(e)}">` : esc(e)} ${l.length}</button>`).join('');
    return `${sep}<article class="msg ${m.by === me ? 'mine' : ''} ${m.game ? 'game' : ''} ${join ? 'join' : ''} ${hit ? 'hit' : ''}" data-ctx="msg" data-m="${m.id}">${m.reply ? `<div class="rep">${ic('reply', 14)} ${m.replyTo ? `<b>${esc(nm(s, m.replyTo.by))}</b> <span data-act="jump" data-id="${m.replyTo.id}">${esc(m.replyTo.text)}</span>` : '<i>Message supprimé</i>'}</div>` : ''}${join ? `<time class="mini">${hm(m.at)}</time>` : `<button class="mav" data-act="profile" data-id="${m.by}">${av(u, 40)}</button>`}<div class="mb">${join ? '' : `<header><button class="mn" data-act="profile" data-id="${m.by}">${m.as ? esc(u.display) : fancy(u, u.display, nameColor(s, m.by))}</button>${s && !m.as ? rolesOf(s, m.by).filter((r) => r.emo).slice(0, 3).map((r) => `<span title="${esc(r.name)}">${esc(r.emo)}</span>`).join('') : ''}${s?.levels.on && s.members[m.by] && xpLevel(s.members[m.by].xp) ? `<em class="lvb" title="Niveau">${xpLevel(s.members[m.by].xp)}</em>` : ''}${m.as ? `<em class="bot">${m.by === 'hook-bot' || m.face ? 'BOT' : 'WEBHOOK'}</em>` : ''}<time title="${esc(new Date(m.at).toLocaleString('fr-FR'))}">${when(m.at)}</time>${m.pinned ? ic('pin', 13) : ''}</header>`}${m.fwd ? `<div class="fwd">${ic('forward', 14)} Transféré de ${esc(m.fwd)}</div>` : ''}${m.text ? `<div class="tx ${big ? 'big' : ''}">${m.game ? `<span class="gm">${esc(m.game)}</span> ` : ''}${md(m.text, meId)}${m.edited ? ' <small class="ed">(modifié)</small>' : ''}</div>` : ''}${m.sticker ? `<img class="stk" src="${esc(Net.file(m.sticker, H))}" alt="Sticker">` : ''}${m.card ? greetCard(m.card, H) : ''}${m.gb ? greetBtns(m) : ''}${m.pan ? bigPan(m.pan, H, m) : ''}${m.btns ? `<div class="bbs">${m.btns.map((b) => `<button class="b" data-act="botBtn" data-b="${esc(b)}">${esc(b)}</button>`).join('')}</div>` : ''}${m.poll ? this.poll(m) : ''}${m.files.length ? `<div class="att">${m.files.map((f) => this.file(f, H)).join('')}</div>` : ''}${rx ? `<div class="rxs">${rx}${btn('emoMsg', 'smile', 'Ajouter une réaction', '', 'rx add')}</div>` : ''}${m.thread ? `<button class="thr" data-act="chan" data-id="${m.thread.id}">${ic('message-circle', 15)} <b>${esc(m.thread.name)}</b> ${plural(m.thread.n, 'message')}</button>` : ''}</div><div class="tools">${btn('emoMsg', 'smile', 'Réagir')}${btn('reply', 'reply', 'Répondre')}${m.by === me && m.text && !m.fwd && !m.game ? btn('edit', 'pencil', 'Modifier') : ''}${btn('more', 'ellipsis', 'Plus d’options')}</div></article>`;
  },
  file(f, h) {
    const url = esc(Net.file(f.id, h));
    if (/^image\/(png|jpeg|gif|webp|avif)$/.test(f.type)) return `<button class="im" data-act="zoom" data-url="${url}" title="${esc(f.name)}"><img src="${url}" alt="${esc(f.name)}"></button>`;
    if (/^video\/(mp4|webm|ogg|quicktime)$/.test(f.type)) return `<video class="vid" src="${url}" controls preload="metadata"></video>`;
    if (f.type.startsWith('audio/')) return `<div class="fl"><span>${esc(f.name)}</span><audio src="${url}" controls preload="metadata"></audio></div>`;
    return `<a class="fl" href="${url}" target="_blank" rel="noreferrer">${ic('file', 24)}<span>${esc(f.name)}<small>${size(f.size)}</small></span>${ic('download')}</a>`;
  },
  poll(m) {
    const all = new Set(m.poll.opts.flatMap((o) => o.votes)).size, max = Math.max(1, ...m.poll.opts.map((o) => o.votes.length));
    return `<div class="poll"><strong>${esc(m.poll.q)}</strong>${m.poll.opts.map((o, i) => { const pc = all ? Math.round((o.votes.length / all) * 100) : 0, on = o.votes.includes(S.me.id); return `<button data-act="vote" data-i="${i}" class="${on ? 'on' : ''} ${o.votes.length === max ? 'top' : ''}" title="${esc(o.votes.map((x) => U(x).display).join(', '))}"><i style="width:${pc}%"></i><span>${on ? ic('check', 15) : ''}${esc(o.t)}</span><b>${pc} %</b></button>`; }).join('')}<small>${plural(all, 'votant')} · ${m.poll.multi ? 'plusieurs choix possibles' : 'un seul choix'}</small></div>`;
  },
  onScroll() {
    const b = $('#msgs'), m = S.msgs[this.cid]; if (!b || !m) return; const far = b.scrollHeight - b.scrollTop - b.clientHeight;
    this.stick = far < 80; $('#tolast').hidden = far < 400; if (this.stick) this.read();
    if (b.scrollTop < 60 && !m.done && !this.busy && m.list.length) { this.busy = true; this.load(this.cid, m.list[0].at).finally(() => { this.busy = false; }); }
  },
  read() { if (this.cid && S.unread[this.cid] && document.hasFocus()) { delete S.unread[this.cid]; Net.fire('read', { chan: this.cid }); draw.rail(); draw.side(); } },
  incoming(m) {
    if (m.son && SND[m.son] && S.at.chan === m.chan && document.hasFocus() && S.me.chosen !== 'dnd') beep(SND[m.son]);
    const d = S.dms.find((x) => x.id === m.chan), lv = levelOf(m.chan); if (d) d.last = m.at; if (S.friends[m.by] === 'block' && !d?.group && d) return;
    const l = S.msgs[m.chan], here = S.at.chan === m.chan && $('#msgs'), mine = m.by === S.me.id;
    if (l && !l.list.some((x) => x.id === m.id)) {
      l.list.push(m);
      if (here) { const b = $('#msgs'); b.insertAdjacentHTML('beforeend', this.html(m, l.list.at(-2))); if (this.stick || mine) { b.scrollTop = b.scrollHeight; $$('img', b.lastElementChild).forEach((i) => { i.onload = () => { b.scrollTop = b.scrollHeight; }; }); } }
    }
    if (S.at.chan === m.chan && chanOf(m.chan)?.type === 'gallery') SALON.gallery(chanOf(m.chan));
    if (S.typing[m.chan]) { delete S.typing[m.chan][m.by]; this.typing(); }
    const hit = m.mentions?.includes(S.me.id);
    if (!mine && !(here && this.stick && document.hasFocus())) {
      if (!m.system || !here) { const u = (S.unread[m.chan] ||= { n: 0, ment: 0 }); u.n++; if (hit) u.ment++; }
      if (lv !== 'none' && (hit || d || (lv === 'all' && !m.system)) && S.me.chosen !== 'dnd') { beep(SND.msg); desk.flash(); notify(d ? (d.group ? `${U(m.by).display} (${dmName(d)})` : U(m.by).display) : `${m.as || nm(spaceOf(m.chan), m.by)} dans ${chanOf(m.chan)?.name}`, m.text || m.card?.title || m.pan?.t || (m.sticker ? 'Sticker' : m.poll ? 'Sondage' : 'Pièce jointe'), () => goChan(m.chan)); }
    }
    const ne = $(`#msgs [data-m="${m.id}"]`); if (ne) ne.classList.add('neuf'); { const z = store.get('look', {}).snd; if (mine && z && SND[z]) beep(SND[z], 0.04); }
    draw.rail(); draw.side();
  },
  update(m) { const l = S.msgs[m.chan]; if (!l) return; const i = l.list.findIndex((x) => x.id === m.id); if (i < 0) return; l.list[i] = m; if (S.at.chan === m.chan && chanOf(m.chan)?.type === 'gallery') return SALON.gallery(chanOf(m.chan)); if (S.at.chan === m.chan) { this.list(this.stick); } },
  remove({ chan, id }) { const l = S.msgs[chan]; if (!l) return; l.list = l.list.filter((x) => x.id !== id); l.list.forEach((x) => { if (x.reply === id) x.replyTo = null; }); if (S.at.chan === chan && chanOf(chan)?.type === 'gallery') SALON.gallery(chanOf(chan)); else if (S.at.chan === chan) this.list(this.stick); if (compose.reply?.id === id || compose.edit?.id === id) this.cancel(); },
  typing() { const z = $('#typing'); if (!z) return; const n = Object.entries(S.typing[this.cid] || {}).filter(([, t]) => t > Date.now()).map(([u]) => nm(curSpace(), u)); z.textContent = !n.length ? '' : n.length > 3 ? 'Plusieurs personnes écrivent…' : n.join(', ') + (n.length > 1 ? ' écrivent…' : ' écrit…'); },
  grow() { const b = $('#box'); if (b) { b.style.height = 'auto'; b.style.height = Math.min(b.scrollHeight, 220) + 'px'; } },
  keepDraft() { const b = $('#box'); if (b && this.cid && !compose.edit) S.drafts[this.cid] = b.value; },
  ctx() { const z = $('#ctx'); if (!z) return; z.innerHTML = compose.edit || compose.reply ? `<div class="cx">${ic(compose.edit ? 'pencil' : 'reply', 15)}<span>${compose.edit ? 'Modification du message' : 'Réponse à <b>' + esc(compose.reply.as || nm(curSpace(), compose.reply.by)) + '</b>'}</span>${btn('cancelCtx', 'x', 'Annuler', '', 'ib xs')}</div>` : ''; },
  cancel() { if (compose.edit) $('#box').value = ''; compose.reply = compose.edit = null; this.ctx(); this.grow(); },
  chips() { const z = $('#files'); if (z) z.innerHTML = compose.files.map((f, i) => `<div class="chip">${f.prev ? `<img src="${f.prev}" alt="">` : ic('file', 20)}<span>${esc(f.name)}<small>${f.id ? size(f.size) : Math.round(f.p * 100) + ' %'}</small></span>${btn('unfile', 'x', 'Retirer', `data-i="${i}"`, 'ib xs')}</div>`).join(''); },
  add(list) {
    const target = compose;
    for (const f of list.slice(0, 10 - target.files.length)) {
      const x = { name: f.name || 'image.png', size: f.size, p: 0, prev: /^image\//.test(f.type) ? URL.createObjectURL(f) : null }; target.files.push(x);
      x.job = Net.upload(f, (p) => { x.p = p; if (compose === target) this.chips(); }, ofChan(this.cid)._h).then((r) => { x.id = r.id; }).catch((e) => { toast(e.message, 'bad'); target.files = target.files.filter((y) => y !== x); }).finally(() => { if (compose === target) this.chips(); });
    }
    this.chips(); $('#box')?.focus();
  },
  async send() {
    const b = $('#box'); if (!b || this.sending) return; const text = b.value.trim(), chan = this.cid, c = compose;
    if (c.edit) { if (!text) return; if (await Net.go('msg.edit', { chan, id: c.edit.id, text })) { if (this.cid === chan) { b.value = S.drafts[chan] || ''; compose.edit = null; this.ctx(); this.grow(); } } return; }
    if (!text && !c.files.length) return; this.sending = true;
    try {
      await Promise.all(c.files.map((f) => f.job)); if (!text && !c.files.length) return;
      const out = !c.files.length && text.startsWith('/') ? slash(text) : text; if (out === null) { if (b.value.trim() === text) b.value = ''; S.drafts[chan] = ''; this.grow(); hideSug(); return; }
      const n = { chan, text: out, files: c.files.map((f) => f.id), reply: c.reply?.id };
      b.value = ''; S.drafts[chan] = ''; this.grow(); hideSug();
      try { await Net.req('msg.send', n); if (this.cid === chan) { compose = { files: [], reply: null, edit: null }; this.ctx(); this.chips(); } }
      catch (e) { toast(e.message, 'bad'); S.drafts[chan] = text; if (this.cid === chan && $('#box') && !$('#box').value) { $('#box').value = text; this.grow(); } }
    } finally { this.sending = false; }
  },
  insert(t) { const b = $('#box'); if (!b) return; b.setRangeText(t, b.selectionStart, b.selectionEnd, 'end'); b.focus(); this.grow(); },
};
const msgOf = (el) => { const id = el.closest('[data-m]')?.dataset.m; return S.msgs[chat.cid]?.list.find((m) => m.id === id); };
function emojis(anchor, pick) {
  const s = curSpace(), own = (s?.emojis || []).filter((e) => e.kind === 'emoji');
  const p = pop((own.length ? `<h4>${esc(s.name)}</h4><div class="eg">${own.map((e) => `<button type="button" data-n=":${e.name}:" title=":${e.name}:"><img class="em" src="${esc(Net.file(e.id, s._h))}" alt=":${e.name}:"></button>`).join('')}</div>` : '') + Object.entries(EMO).map(([k, v]) => `<h4>${k}</h4><div class="eg">${v.split(' ').map((e) => `<button type="button">${e}</button>`).join('')}</div>`).join(''), anchor, 'emo');
  p.onclick = (e) => { const b = e.target.closest('button'); if (b) { e.stopPropagation(); closePop(); pick(b.dataset.n || b.textContent); } };
}
/* Suggestions de @pseudo */
let sug = null;
function hideSug() { if (sug) { sug = null; closePop(); } }
function suggest() {
  const b0 = $('#box'), cm = /^([/!])([a-z0-9_-]*)$/i.exec(b0.value); if (cm) { const l = (cm[1] === '/' ? SLASH : (curSpace()?.cmds || []).map((c) => [c.name, c.text.slice(0, 50)])).filter(([n]) => n.startsWith(cm[2].toLowerCase())).slice(0, 9).map(([name, d]) => ({ id: '', name, cmd: cm[1], display: d })); if (l.length) { sug = { l, i: 0, len: cm[2].length }; paintSug(); return; } return hideSug(); }
  const b = $('#box'), m = /(?:^|\s)@([a-z0-9_.-]*)$/i.exec(b.value.slice(0, b.selectionStart)); if (!m) return hideSug();
  const q = m[1].toLowerCase(), s = curSpace(), ids = s ? Object.keys(s.members) : S.dms.find((d) => d.id === chat.cid)?.users || [];
  const l = ids.filter((i) => i !== S.me.id).map(U).filter((u) => u.name.includes(q) || u.display.toLowerCase().includes(q) || nm(s, u.id).toLowerCase().includes(q)).slice(0, 7); if (s) s.roles.filter((r) => r.id !== 'all' && (r.ment || can(s, 'everyone')) && slug(r.name).includes(q)).slice(0, 3).forEach((r) => l.push({ id: '', name: slug(r.name), display: r.name, color: r.color, status: '' })); if (s && can(s, 'everyone') && 'tous'.startsWith(q)) l.push({ id: '', name: 'tous', display: 'Tout le salon', color: '#e8a13a', status: '' });
  if (!l.length) return hideSug();
  sug = { l, i: 0, len: m[1].length }; paintSug();
}
function paintSug() { const p = pop(sug.l.map((u, i) => `<button class="mi ${i === sug.i ? 'on' : ''}" data-i="${i}">${u.cmd ? `<b>${u.cmd}${esc(u.name)}</b><small class="grow">${esc(u.display)}</small>` : `${av(u, 22)}<span>${esc(u.display)}</span><small>@${esc(u.name)}</small>`}</button>`).join(''), $('.comp')); p.style.top = 'auto'; p.style.bottom = innerHeight - $('.comp').getBoundingClientRect().top + 6 + 'px'; p.onmousedown = (e) => { e.preventDefault(); const x = e.target.closest('[data-i]'); if (x) { sug.i = +x.dataset.i; takeSug(); } }; }
function takeSug() { const b = $('#box'), e = b.selectionStart; b.setRangeText(sug.l[sug.i].name + ' ', e - sug.len, e, 'end'); hideSug(); b.focus(); }
function notify(title, body, click) { if (store.get('notifs', true) === false) return; const n = new Notification(title, { body: body.slice(0, 160), silent: true }); n.onclick = () => { desk.focus(); click?.(); }; }

Object.assign(A, {
  send: () => chat.send(), attach: () => $('#pick').click(), cancelCtx: () => chat.cancel(),
  unfile: (el) => { compose.files.splice(+el.dataset.i, 1); chat.chips(); },
  toLast: () => { const b = $('#msgs'); b.scrollTop = b.scrollHeight; },
  emoBox: (el) => emojis(el, (e) => chat.insert(e)),
  emoMsg: (el) => { const m = msgOf(el); emojis(el, (emoji) => Net.go('msg.react', { chan: m.chan, id: m.id, emoji })); },
  react: (el) => { const m = msgOf(el); Net.go('msg.react', { chan: m.chan, id: m.id, emoji: el.dataset.e }); },
  reply: (el) => { chat.cancel(); compose.reply = msgOf(el); chat.ctx(); $('#box')?.focus(); },
  edit: (el) => editMsg(msgOf(el)),
  more: (el, e) => ctxMenu.msg(msgOf(el), el), pin: (el) => { const m = msgOf(el); Net.go('msg.pin', { chan: m.chan, id: m.id }); },
  async del(el, e) { const m = msgOf(el); if (e.shiftKey || await ask('Supprimer ce message ?', 'Il disparaîtra pour tout le monde. (Maj + clic pour supprimer sans confirmation)', 'Supprimer')) Net.go('msg.delete', { chan: m.chan, id: m.id }); },
  vote: (el) => { const m = msgOf(el); Net.go('poll.vote', { chan: m.chan, id: m.id, opt: +el.dataset.i }); },
  jump: (el) => { const x = $(`#msgs [data-m="${el.dataset.id}"]`); if (!x) return toast('Ce message est plus haut dans l’historique.'); x.scrollIntoView({ block: 'center' }); x.classList.remove('flash'); void x.offsetWidth; x.classList.add('flash'); },
  zoom: (el) => modal(`<img src="${esc(el.dataset.url)}" alt="">`, 'zoom'),
  spoil: (el) => el.classList.add('seen'),
  poll() { modal(`<h2>Nouveau sondage</h2><form data-form="poll"><label>Question<input name="q" maxlength="200" required autofocus placeholder="On joue à quoi ce soir ?"></label><fieldset id="popts"><legend>Choix</legend><input name="o" maxlength="100" aria-label="Choix 1" required><input name="o" maxlength="100" aria-label="Choix 2" required></fieldset><button type="button" class="b" data-act="pollMore">${ic('plus', 15)} Ajouter un choix</button><label class="sw"><input type="checkbox" name="multi"><span>Autoriser plusieurs choix</span></label><div class="row end"><button type="button" class="b" data-act="close">Annuler</button><button class="b go">Publier le sondage</button></div></form>`, 'small'); },
  pollMore() { const z = $('#popts'), n = $$('input', z).length; if (n >= 10) return; const i = document.createElement('input'); i.name = 'o'; i.maxLength = 100; i.setAttribute('aria-label', 'Choix ' + (n + 1)); z.append(i); i.focus(); },
  async pins(el) { const l = await Net.go('msg.pins', { chan: chat.cid }); if (!l) return; const p = pop(`<h4>Messages épinglés</h4>${Array.isArray(l) && l.length ? l.map(mini).join('') : '<p class="hint">Rien d’épinglé ici pour le moment.</p>'}`, el, 'wide'); p.dataset.k = 'pins'; },
  members() { S.members = !S.members; store.set('presents', S.members); draw.members(); chat.head(); },
  search() { modal(`<form data-form="search" class="srch" id="sf">${ic('search')}<input name="q" minlength="2" maxlength="100" placeholder="Chercher dans ${esc(curSpace().name)}" autofocus></form><div class="row filt"><label>De<select name="by" form="sf"><option value="">Tout le monde</option>${Object.keys(curSpace().members).map((u) => `<option value="${u}">${esc(nm(curSpace(), u))}</option>`).join('')}</select></label><label>Contient<select name="has" form="sf"><option value="">Peu importe</option><option value="file">Un fichier</option><option value="link">Un lien</option><option value="pin">Épinglé</option></select></label></div><div id="found"><p class="hint">Tape au moins deux lettres puis Entrée.</p></div>`, 'wide'); },
  async found(el) { closeModal(); closePop(); const { c, id } = el.dataset; if (S.at.chan !== c) goChan(c); for (let i = 0; i < 40 && !S.msgs[c]; i++) await new Promise((r) => setTimeout(r, 50)); A.jump({ dataset: { id } }); },
});
const mini = (m) => `<button class="mini-m" data-act="found" data-c="${m.chan}" data-id="${m.id}">${av(U(m.by), 28)}<span><b>${esc(U(m.by).display)}</b> <small>${esc(chanOf(m.chan)?.name || '')} · ${when(m.at)}</small><br>${esc((m.text || m.poll?.q || 'Pièce jointe').slice(0, 180))}</span></button>`;
function editMsg(m) { if (!m) return; chat.keepDraft(); compose.reply = null; compose.edit = m; chat.ctx(); const b = $('#box'); b.value = m.text; chat.grow(); b.focus(); }
F.poll = async (d, f) => { const o = [...new FormData(f).getAll('o')].map((x) => x.trim()).filter(Boolean); if (await Net.go('msg.send', { chan: chat.cid, poll: { q: d.q, opts: o, multi: !!d.multi } })) closeModal(); };
F.search = async (d) => { const l = await Net.go('msg.search', { space: S.at.space, ...d }); if (l && $('#found')) $('#found').innerHTML = l.length ? l.map(mini).join('') : '<p class="hint">Aucun message ne correspond.</p>'; };


/* Message vocal, stickers, transfert, fils */
let rec = null;
Object.assign(A, {
  async rec(el) {
    if (rec) return rec.stop(); const cid = chat.cid; let st; try { st = await V.getMic(); } catch { return toast('Micro introuvable ou refusé.', 'bad'); }
    const parts = [], r = new MediaRecorder(st, { mimeType: 'audio/webm;codecs=opus' }), t0 = Date.now(); rec = r; r.ondataavailable = (e) => parts.push(e.data);
    el.classList.add('red'); $('#box').placeholder = 'Enregistrement… clique encore sur le micro pour envoyer'; const lim = setTimeout(() => r.state !== 'inactive' && r.stop(), 300000);
    r.onstop = async () => { clearTimeout(lim); rec = null; st.getTracks().forEach((t) => t.stop()); if ($('[data-act=rec]')) { $('[data-act=rec]').classList.remove('red'); $('#box').placeholder = 'Écrire…'; } if (Date.now() - t0 < 600) return toast('Trop court. Clique une fois pour commencer, une fois pour envoyer.'); const o = ofChan(cid); if (!o) return; try { const f = await Net.upload(new File(parts, 'Message vocal.webm', { type: 'audio/webm' }), null, o._h); await Net.req('msg.send', { chan: cid, files: [f.id] }); } catch (e) { toast(e.message, 'bad'); } }; r.start();
  },
  stickers(el) { const s = curSpace(); const p = pop(`<h4>Stickers de ${esc(s.name)}</h4><div class="sg">${s.emojis.filter((e) => e.kind === 'sticker').map((e) => `<button data-s="${e.id}" title="${e.name}"><img src="${esc(Net.file(e.id, s._h))}" alt="${e.name}"></button>`).join('')}</div>`, el, 'emo'); p.onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { closePop(); Net.go('msg.send', { chan: chat.cid, sticker: b.dataset.s }); } }; },
});
function forward(m) {
  const src = ofChan(m.chan)._h, l = [...S.dms.filter((d) => d._h === src).map((d) => [d.id, dmName(d), 'Privé', 'at-sign']), ...S.spaces.filter((s) => s._h === src).flatMap((s) => s.channels.filter((c) => c.type === 'text' && canWrite(s, c)).map((c) => [c.id, c.name, s.name, 'message-square']))];
  modal(`<h2>Transférer à…</h2>${l.map(([id, n, w, i]) => `<button class="mi" data-act="fwdTo" data-id="${id}">${ic(i)}<span>${esc(n)}</span><small>${esc(w)}</small></button>`).join('')}`, 'small');
  A.fwdTo = async (el) => { if (await Net.go('msg.send', { chan: el.dataset.id, fwd: { chan: m.chan, id: m.id } })) { closeModal(); toast('Message transféré.'); } };
}
function threadFrom(m) { modal(`<h2>Créer un fil</h2><form data-form="thread" data-chan="${m.chan}" data-id="${m.id}"><label>Titre<input name="name" maxlength="60" required autofocus value="${esc((m.text || 'Discussion').slice(0, 50))}"></label><div class="row end"><button type="button" class="b" data-act="close">Annuler</button><button class="b go">Créer le fil</button></div></form>`, 'small'); }
A.newPost = () => modal(`<h2>Nouveau post</h2><form data-form="thread" data-chan="${S.at.chan}"><label>Titre<input name="name" maxlength="60" required autofocus></label><label>Message<textarea name="text" rows="5" maxlength="4000" required></textarea></label><div class="row end"><button type="button" class="b" data-act="close">Annuler</button><button class="b go">Publier</button></div></form>`, 'small');
F.thread = async (d, f) => { const r = await Net.go('thread.create', { chan: f.dataset.chan, id: f.dataset.id, ...d }); if (r) { closeModal(); await until(() => chanOf(r.id)); goChan(r.id); } };
const until = async (f) => { for (let i = 0; i < 60 && !f(); i++) await new Promise((r) => setTimeout(r, 30)); return f(); };
