'use strict';
// Prépare les polices, le jeu d'icônes et l'icône de l'appli à partir des paquets npm.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const nm = path.join(__dirname, '..', 'node_modules'), ui = path.join(__dirname, '..', 'src', 'ui');
const f = (p, o) => fs.copyFileSync(path.join(nm, '@fontsource-variable', p), path.join(ui, 'fonts', o));
f('bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', 'bricolage.woff2');
f('instrument-sans/files/instrument-sans-latin-wght-normal.woff2', 'instrument.woff2');
f('instrument-sans/files/instrument-sans-latin-wght-italic.woff2', 'instrument-i.woff2');
f('nunito/files/nunito-latin-wght-normal.woff2', 'nunito.woff2');
f('atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2', 'atkinson.woff2');
f('lora/files/lora-latin-wght-normal.woff2', 'lora.woff2');
const names = 'smartphone arrow-left send maximize-2 log-in mail rotate-cw house external-link radio gem rocket minus triangle-alert flag user play volume-2 pencil id-card plug unplug images newspaper door-closed heart key heading type square-mouse-pointer minus square-kanban audio-lines message-square corner-down-right bookmark alarm-clock trophy terminal paintbrush sparkles grip-vertical hash volume-2 lock plus search settings users mic mic-off headphones headphone-off phone phone-off monitor-up monitor-x video video-off smile paperclip send-horizontal reply pencil trash-2 pin pin-off x chevron-down chevron-up chart-column shield link ban scroll-text layout-dashboard sliders-horizontal copy check log-out message-circle at-sign palette user download file crown door-open list-checks bell arrow-down circle-help app-window server folder-open user-minus maximize ellipsis compass messages-square megaphone calendar timer webhook bot forward sticker globe keyboard circle-user music clock chevron-right chevron-left image key-round upload user-plus user-x wifi-off mail-open play square move-right gamepad-2 graduation-cap heart'.split(' ');
const out = {};
for (const n of names) {
  const file = path.join(nm, 'lucide-static', 'icons', n + '.svg'); if (!fs.existsSync(file)) { console.error('Icône absente : ' + n); continue; }
  const s = fs.readFileSync(file, 'utf8');
  out[n] = s.slice(s.indexOf('>', s.indexOf('<svg')) + 1, s.lastIndexOf('</svg>')).replace(/\s+/g, ' ').trim();
}
fs.writeFileSync(path.join(ui, 'js', 'icons.js'), '/* Icônes Lucide (licence ISC) — fichier généré par build/assets.js */\nconst ICONS = ' + JSON.stringify(out, null, 1) + ';\n');
const svg = path.join(ui, 'logo.svg'), big = path.join(ui, 'icon.png');
const tmp = path.join(require('os').tmpdir(), 'palabre-logo.svg');
fs.writeFileSync(tmp, fs.readFileSync(svg, 'utf8').replace('width="64" height="64">', 'width="512" height="512">'));
execFileSync('convert', ['-background', 'none', tmp, big]);
const pngToIco = require('png-to-ico');
(pngToIco.default || pngToIco)(big).then((b) => fs.writeFileSync(path.join(__dirname, 'icon.ico'), b));
