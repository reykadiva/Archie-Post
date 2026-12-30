const fs = require('fs');
const path = require('path');
const paths = require('./paths');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function list(config) {
  return (config.services && config.services.list) || [];
}

function byId(config, id) {
  return list(config).find((service) => service.id === id) || null;
}

function imageDir(service) {
  if (!service || !service.imageDir) return null;
  return path.resolve(paths.ROOT, service.imageDir);
}

function imageFiles(service) {
  const dir = imageDir(service);
  if (!dir || !fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => IMAGE_EXT.has(path.extname(file).toLowerCase()))
    .sort()
    .map((file) => path.join(dir, file));
}

function spec(service, audience) {
  return `${service.id}/${audience}`;
}

function audienceFor(service, cycleIndex) {
  const list = service.audiences || [];
  if (!list.length) return null;
  if (!service.alternate || list.length === 1) return list[0];
  const index = ((cycleIndex % list.length) + list.length) % list.length;
  return list[index];
}

module.exports = { list, byId, imageDir, imageFiles, spec, audienceFor };
