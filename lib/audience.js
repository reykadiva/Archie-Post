// Satu tempat untuk aturan penamaan set konten: "layanan/audience".
// Tanpa awalan layanan, dianggap layanan lama (aplikasi-premium) supaya kode lama tetap jalan.
const DEFAULT_SERVICE = 'aplikasi-premium';

function resolve(spec) {
  const raw = spec === undefined || spec === null ? '' : String(spec);
  const cut = raw.indexOf('/');
  if (cut > 0) {
    return { service: raw.slice(0, cut), audience: raw.slice(cut + 1), spec: raw };
  }
  return { service: DEFAULT_SERVICE, audience: raw, spec: `${DEFAULT_SERVICE}/${raw}` };
}

module.exports = { resolve, DEFAULT_SERVICE };
