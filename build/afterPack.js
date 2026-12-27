'use strict';
// Met l'icône et les infos de version dans l'exe sans avoir besoin de Windows ni de Wine.
const fs = require('fs'), path = require('path');
module.exports = async (ctx) => {
  if (ctx.electronPlatformName !== 'win32') return;
  const R = await import('resedit');
  const info = ctx.packager.appInfo, file = path.join(ctx.appOutDir, info.productFilename + '.exe');
  const exe = R.NtExecutable.from(fs.readFileSync(file), { ignoreCert: true }), res = R.NtExecutableResource.from(exe);
  const ico = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  const g = R.Resource.IconGroupEntry.fromEntries(res.entries)[0];
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map((i) => i.data));
  const v = R.Resource.VersionInfo.fromEntries(res.entries)[0], [a, b, c] = info.version.split('.').map(Number);
  v.setFileVersion(a, b, c, 0); v.setProductVersion(a, b, c, 0);
  for (const l of v.getAllLanguagesForStringValues()) v.setStringValues(l, { ProductName: 'Palabre', FileDescription: 'Palabre', CompanyName: 'Palabre', LegalCopyright: '', OriginalFilename: 'Palabre.exe', InternalName: 'Palabre' });
  v.outputToResourceEntries(res.entries); res.outputResource(exe);
  fs.writeFileSync(file, Buffer.from(exe.generate()));
};
