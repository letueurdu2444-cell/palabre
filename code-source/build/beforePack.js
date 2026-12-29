'use strict';
// À chaque mise à jour, l'installateur demandait à Windows de recharger toutes les icônes du PC : le bureau clignotait.
// On garde ce rechargement pour la première installation seulement ; ensuite, seul le raccourci de Palabre est rafraîchi.
const fs = require('fs'), path = require('path');
module.exports = async () => {
  const dir = path.join(path.dirname(require.resolve('app-builder-lib/package.json')), 'templates', 'nsis');
  for (const [f, re, link] of [['include/installer.nsh', /^( *)System::Call 'Shell32::SHChangeNotify\(i 0x8000000, i 0, i 0, i 0\)'$/m, '$newDesktopLink'], ['uninstaller.nsh', /^( *)System::Call 'shell32::SHChangeNotify\(i, i, i, i\) v \(0x08000000, 0, 0, 0\)'$/m, '']]) {
    const p = path.join(dir, f), s = fs.readFileSync(p, 'utf8'); if (s.includes('; palabre')) continue; if (!re.test(s)) throw new Error(`Installateur : ${f} a changé, à revoir dans build/beforePack.js`);
    fs.writeFileSync(p, s.replace(re, (m, i) => `${i}; palabre\n${i}\${ifNot} \${isUpdated}\n${i}  ${m.trim()}\n${link ? `${i}\${else}\n${i}  System::Call 'Shell32::SHChangeNotify(i 0x2000, i 5, w "${link}", i 0)'\n` : ''}${i}\${endIf}`));
  }
};
