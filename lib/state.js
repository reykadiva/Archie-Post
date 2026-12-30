const fs = require('fs');
const path = require('path');
const paths = require('./paths');

const EMPTY = { version: 1, usage: {}, lastPlatform: null, lastAudience: null, history: [] };

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return structuredClone(fallback);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return structuredClone(fallback);
  }
}

function writeAtomic(file, value) {
  paths.ensure(path.dirname(file));
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function load() {
  const state = readJson(paths.stateFile, EMPTY);
  state.usage = state.usage || {};
  state.history = state.history || [];
  return state;
}

function save(state) {
  writeAtomic(paths.stateFile, state);
}

const audienceSpec = require('./audience');

function usageKey(platform, audience, textId) {
  return `${platform}|${audienceSpec.resolve(audience).spec}|${textId}`;
}

function countOf(state, platform, audience, textId) {
  const entry = state.usage[usageKey(platform, audience, textId)];
  return entry ? entry.count || 0 : 0;
}

function markUsed(state, platform, audience, textId) {
  const key = usageKey(platform, audience, textId);
  const entry = state.usage[key] || { count: 0, last: null };
  entry.count += 1;
  entry.last = new Date().toISOString();
  state.usage[key] = entry;
  return entry;
}

function addHistory(state, record, limit = 300) {
  state.history.unshift({ ...record, at: new Date().toISOString() });
  if (state.history.length > limit) state.history.length = limit;
}

module.exports = { load, save, countOf, markUsed, addHistory, usageKey };
