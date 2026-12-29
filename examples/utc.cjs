// Replace this body with your own persistence or scheduling code. Async works too.
module.exports = async (iso, zone) => {
  const stored = JSON.stringify({ instant: new Date(iso).toISOString(), zone });
  const restored = JSON.parse(stored);
  return restored.instant;
};
