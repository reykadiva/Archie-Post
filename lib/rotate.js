const state = require('./state');

function counts(blocks, platform, audience, snapshot) {
  return blocks.map((b) => ({
    ...b,
    used: state.countOf(snapshot, platform, audience, b.id),
  }));
}

function leastUsedTier(items) {
  if (!items.length) return [];
  const min = Math.min(...items.map((i) => i.used));
  return items.filter((i) => i.used === min);
}

function pickByEnter(blocks, platform, audience, snapshot) {
  const items = counts(blocks, platform, audience, snapshot);
  const tier = leastUsedTier(items);
  const chosen = tier[Math.floor(Math.random() * tier.length)];
  return { item: chosen, tierSize: tier.length, tierUsed: chosen.used };
}

function pickByNumber(blocks, platform, audience, snapshot, number) {
  const items = counts(blocks, platform, audience, snapshot);
  const chosen = items.find((i) => i.id === number);
  return chosen ? { item: chosen, tierSize: 1, tierUsed: chosen.used } : null;
}

module.exports = { counts, leastUsedTier, pickByEnter, pickByNumber };
