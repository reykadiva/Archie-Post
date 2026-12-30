const fs = require('fs');
const path = require('path');
const paths = require('./paths');
const audience = require('./audience');

const BLOCK_SPLIT = /^[ \t]*---[ \t]*$/m;

function serviceDirs() {
  if (!fs.existsSync(paths.content)) return [];
  return fs
    .readdirSync(paths.content, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .filter((entry) => {
      const dir = path.join(paths.content, entry.name);
      return fs.readdirSync(dir, { withFileTypes: true }).some((child) => child.isDirectory());
    })
    .map((entry) => entry.name)
    .sort();
}

function audienceFile(platform, spec) {
  const resolved = audience.resolve(spec);
  return path.join(paths.content, resolved.service, platform, `${resolved.audience}.txt`);
}

function load(platform, spec) {
  const resolved = audience.resolve(spec);
  const file = audienceFile(platform, spec);

  if (!fs.existsSync(file)) {
    return { platform, ...resolved, file, blocks: [], missing: true };
  }

  const raw = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
  const blocks = raw
    .split(BLOCK_SPLIT)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((text, index) => ({
      id: index + 1,
      text,
      chars: text.length,
      hashtags: text.match(/#[\p{L}\p{N}_]+/gu) || [],
    }));

  return { platform, ...resolved, file, blocks, missing: false };
}

function platforms() {
  const found = new Set();
  for (const service of serviceDirs()) {
    const dir = path.join(paths.content, service);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) found.add(entry.name);
    }
  }
  return [...found].sort();
}

function audiences(platform) {
  const out = [];
  for (const service of serviceDirs()) {
    const dir = path.join(paths.content, service, platform);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (file.endsWith('.txt')) out.push(`${service}/${path.basename(file, '.txt')}`);
    }
  }
  return out.sort();
}

module.exports = { load, platforms, audiences, audienceFile, serviceDirs };
