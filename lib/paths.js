const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');

function ensure(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = {
  ROOT,
  content: path.join(ROOT, 'content'),
  images: path.join(ROOT, 'images'),
  data: path.join(ROOT, 'data'),
  logs: path.join(ROOT, 'logs'),
  diagnostics: path.join(ROOT, 'diagnostics'),
  profiles: path.join(ROOT, 'profiles'),
  settingsFile: path.join(ROOT, 'settings.json'),
  stateFile: path.join(ROOT, 'data', 'state.json'),
  historyFile: path.join(ROOT, 'data', 'history.json'),
  chromeProfile: path.join(ROOT, 'profiles', 'chrome'),
  ensure,
};
