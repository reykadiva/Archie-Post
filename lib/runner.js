const content = require('./content');
const rotate = require('./rotate');
const stateStore = require('./state');
const services = require('./services');
const postflow = require('./postflow');

function pickTarget(config, platform, types) {
  const cfg = config.platforms[platform] || {};
  const list = cfg.targets || [];
  if (!list.length) return null;
  if (!types || !types.length) return list[0];
  const matched = list.filter((target) => types.includes(target.type));
  return matched.length ? matched[0] : null;
}

async function postOne({ config, state, service, platform, audience, headless, targetTypes, log, waitHuman }) {
  const spec = services.spec(service, audience);
  const loaded = content.load(platform, spec);

  if (!loaded.blocks.length) {
    return { status: 'skipped', code: 'NO_CONTENT', detail: `konten ${spec}/${platform} kosong` };
  }

  const images = services.imageFiles(service);
  if (!images.length) {
    return { status: 'skipped', code: 'NO_IMAGE', detail: `gambar ${service.imageDir} belum ada` };
  }

  const pick = rotate.pickByEnter(loaded.blocks, platform, spec, state);
  const target = pickTarget(config, platform, targetTypes);

  const job = {
    service: service.id,
    platform,
    audience,
    textId: pick.item.id,
    caption: pick.item.text,
    images,
    target,
  };

  log(`teks #${job.textId} (${job.caption.length} chr)${target ? ` -> ${target.name}` : ''}`);

  const hooks = {
    log,
    waitHuman,
    beforeSubmit: async () => true,
    attach: false,
    headless,
  };

  let result = await postflow.post(job, config, hooks);

  // Facebook kadang menolak unggahan gambar (album penuh / pembatasan sementara).
  // Teks tetap dikirim supaya layanan tidak kosong sama sekali di slot itu.
  if (result.status === 'failed' && result.code === 'UPLOAD' && job.images.length) {
    log('gambar ditolak, ulang kirim tanpa gambar');
    result = await postflow.post({ ...job, images: [] }, config, hooks);
    if (result.status === 'posted' || result.status === 'unverified') {
      result.detail = `${result.detail || 'terkirim'} (tanpa gambar)`;
    }
  }

  if (result.status === 'posted' || result.status === 'unverified') {
    stateStore.markUsed(state, platform, spec, job.textId);
    state.lastPlatform = platform;
    state.lastAudience = spec;
    stateStore.addHistory(state, {
      service: service.id,
      platform,
      audience,
      textId: job.textId,
      target: target ? target.name : null,
      status: result.status,
      detail: result.detail,
    });
    stateStore.save(state);
  }

  return result;
}

module.exports = { postOne, pickTarget };
