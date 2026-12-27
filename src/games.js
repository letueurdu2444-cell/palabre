'use strict';
/*
 * Jeu en cours : liste les fenêtres ouvertes sur ce PC et reconnaît les jeux. Rien ne démarre sans l'accord de la personne,
 * et seuls le nom et le logo du jeu reconnu quittent le PC, jamais la liste des programmes.
 */
const { spawn } = require('child_process'), path = require('path');
const KNOWN = { hytale: 'Hytale', hytaleclient: 'Hytale', rocketleague: 'Rocket League', 'fortniteclient-win64-shipping': 'Fortnite', 'valorant-win64-shipping': 'VALORANT', 'league of legends': 'League of Legends', cs2: 'Counter-Strike 2', gta5: 'GTA V', gta5_enhanced: 'GTA V', gta6: 'GTA VI', fivem: 'FiveM', robloxplayerbeta: 'Roblox', 'minecraft.windows': 'Minecraft', overwatch: 'Overwatch 2', r5apex: 'Apex Legends', r5apex_dx12: 'Apex Legends', cod: 'Call of Duty', genshinimpact: 'Genshin Impact', starrail: 'Honkai: Star Rail', zenlesszonezero: 'Zenless Zone Zero', wow: 'World of Warcraft', hearthstone: 'Hearthstone', 'diablo iv': 'Diablo IV', 'eldenring': 'Elden Ring', terraria: 'Terraria', 'stardew valley': 'Stardew Valley', 'among us': 'Among Us', osu: 'osu!', 'osu!': 'osu!', factorio: 'Factorio', dofus: 'Dofus', wakfu: 'Wakfu', trackmania: 'Trackmania', rainbowsix: 'Rainbow Six Siege', escapefromtarkov: 'Escape from Tarkov', worldoftanks: 'World of Tanks', warframe: 'Warframe', 'warframe.x64': 'Warframe', ravenfall: 'Ravenfall' };
const STORES = [/\\steamapps\\common\\([^\\]+)\\/i, /\\epic games\\([^\\]+)\\/i, /\\xboxgames\\([^\\]+)\\/i, /\\gog (?:galaxy\\)?games\\([^\\]+)\\/i, /\\riot games\\([^\\]+)\\/i, /\\ubisoft game launcher\\games\\([^\\]+)\\/i, /\\ea games\\([^\\]+)\\/i];
const NOT = /^(launcher|epic games launcher|epic online services|directxredist|riot client|steamworks shared|steamvr|wallpaper_engine|wallpaper engine|soundpad|obs studio|blender|directx_redist|ue_\d.*)$/i, NOTEXE = /(launcher|crash|unins|setup|helper|service|updater|anticheat|overlay)/i;
function match(l, extra = [], hide = []) {
  for (const w of Array.isArray(l) ? l : []) {
    const p = String(w?.p || ''), exe = path.win32.basename(p).replace(/\.exe$/i, '').toLowerCase(), t = String(w?.t || ''); if (!exe || hide.includes(exe)) continue;
    const mine = extra.find((e) => e.exe === exe); if (mine) return { name: mine.name, exe, path: p };
    if (/^javaw?$/.test(exe)) { if (/^minecraft/i.test(t)) return { name: 'Minecraft', exe, path: p }; continue; }
    if (KNOWN[exe]) return { name: KNOWN[exe], exe, path: p }; if (NOTEXE.test(exe)) continue;
    for (const r of STORES) { const m = r.exec(p); if (m && !NOT.test(m[1])) return { name: m[1].replace(/_/g, ' ').slice(0, 60), exe, path: p }; }
  }
  return null;
}
/* Une seule petite tâche PowerShell, arrêtée avec Palabre (elle surveille aussi que Palabre tourne encore). */
const script = (pid) => `$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;while($true){if(-not(Get-Process -Id ${pid})){exit};$l=@(Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.Path}|ForEach-Object{@{p=$_.Path;t=$_.MainWindowTitle}});[Console]::WriteLine((ConvertTo-Json -Compress -InputObject $l));Start-Sleep -Seconds 15}`;
module.exports = { match, KNOWN, watch(on, { fake } = {}) {
  if (fake) { const go = () => on(fake()); go(); const t = setInterval(go, 700); return () => clearInterval(t); }
  if (process.platform !== 'win32') return () => {};
  let buf = '', dead = false, c = null, tries = 0;
  const start = () => { c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); c.stdout.setEncoding('utf8'); c.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (s) try { on(JSON.parse(s)); tries = 0; } catch { /* ligne incomplète */ } } if (buf.length > 2e6) buf = ''; }); c.on('error', () => {}); c.on('exit', () => { if (!dead && tries++ < 5) setTimeout(start, 30000); }); };
  start(); return () => { dead = true; c?.kill(); };
} };
