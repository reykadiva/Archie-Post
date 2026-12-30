const fs = require('fs');
const path = require('path');
const paths = require('./paths');

function resolveSet(config, platform) {
  const list = config.imageSets[platform] || config.imageSets.default || [];
  return list.map((entry) => (path.isAbsolute(entry) ? entry : path.resolve(paths.ROOT, entry)));
}

function check(files) {
  const missing = files.filter((file) => !fs.existsSync(file));
  const sizes = files
    .filter((file) => fs.existsSync(file))
    .map((file) => ({ file, kb: Math.round(fs.statSync(file).size / 1024) }));
  return { ok: missing.length === 0 && files.length > 0, missing, sizes };
}

module.exports = { resolveSet, check };
