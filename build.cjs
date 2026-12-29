'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname,p),'utf8');
const files = {LICENSE:'LICENSE',STYLE:'web/style.css',CORE:'src/foldprobe.cjs',MATRIX:'src/matrix.cjs',
  EXPORT:'src/regression.cjs',APP:'web/app.js'};
let html = read('web/index.html');
for (const [key, file] of Object.entries(files)) {
  const slot = '/*' + key + '*/';
  if (html.split(slot).length !== 2) throw new Error('Expected exactly one slot for ' + key);
  html = html.replace(slot, () => read(file));
}
if (/\/\*[A-Z]+\*\//.test(html)) throw new Error('Unresolved template slot');
const target = path.join(__dirname,'ChronoGuard.html');
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target,'utf8')!==html) throw new Error('Run node build.cjs to refresh ChronoGuard.html.');
} else fs.writeFileSync(target,html);
