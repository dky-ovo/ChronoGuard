// This intentionally lossy adapter reconstructs every ambiguous time as the first one.
const fp = require('../src/foldprobe.cjs');
module.exports = (iso, zone) => {
  const local = fp.resolve(zone,iso).local;
  return fp.resolve(zone,local,'earlier').iso;
};
