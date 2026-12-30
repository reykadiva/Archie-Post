const modules = {
  facebook: require('./facebook'),
  x: require('./x'),
  threads: require('./threads'),
};

function get(key) {
  const mod = modules[key];
  if (!mod) throw new Error(`Platform "${key}" belum punya modul`);
  return mod;
}

function keys() {
  return Object.keys(modules);
}

module.exports = { get, keys, modules };
