const fs = require('fs');
const paths = require('./paths');

const DEFAULTS = {
  version: 1,
  browser: {
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    windowWidth: 1440,
    windowHeight: 900,
    keepOpenOnError: true,
  },
  posting: {
    confirmBeforePost: true,
    openPreview: true,
    typeDelayMs: [12, 38],
    lineDelayMs: [60, 180],
    submitWaitMs: 25000,
    verifyTimeoutMs: 20000,
    keepDiagnostics: 20,
  },
  platforms: {},
  imageSets: { default: [] },
  services: { slotMinutes: 60, cooldownMinutes: 180, anchorHour: 7, list: [] },
  boot: { animate: true, sessionCacheMinutes: 0 },
};

function merge(base, override) {
  if (Array.isArray(base) || Array.isArray(override)) return override === undefined ? base : override;
  if (typeof base !== 'object' || base === null) return override === undefined ? base : override;
  if (typeof override !== 'object' || override === null) return base;
  const out = { ...base };
  for (const key of Object.keys(override)) out[key] = merge(base[key], override[key]);
  return out;
}

function load() {
  if (!fs.existsSync(paths.settingsFile)) throw new Error(`settings.json tidak ada di ${paths.settingsFile}`);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(paths.settingsFile, 'utf8'));
  } catch (err) {
    throw new Error(`settings.json tidak bisa dibaca: ${err.message}`);
  }
  return merge(DEFAULTS, raw);
}

module.exports = { load, DEFAULTS };
