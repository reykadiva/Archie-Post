const fs = require('fs');
const path = require('path');
const paths = require('./paths');

const cache = new Map();

function parse(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function all() {
  if (cache.has('all')) return cache.get('all');
  const file = path.join(paths.ROOT, '.env');
  const data = fs.existsSync(file) ? parse(fs.readFileSync(file, 'utf8')) : {};
  cache.set('all', data);
  return data;
}

function get(key) {
  if (process.env[key]) return process.env[key].trim();
  return (all()[key] || '').trim();
}

function has(keys) {
  return keys.every((key) => Boolean(get(key)));
}

function reload() {
  cache.clear();
}

module.exports = { get, has, reload };
