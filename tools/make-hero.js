// Hero CLI: wordmark ARCHIE sebagai pixel-art blok + logo di kanan.
// Wordmark digambar dari grid karakter (bukan font) supaya tetap tajam di resolusi terminal.
// Output: lib/brand-art.js
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT = path.resolve(__dirname, '..');
const LOGO = path.join(ROOT, 'assets', 'archie-logo.png');

const CREAM = [244, 237, 224];
const ORANGE = [245, 166, 35];
const SHADOW = [58, 55, 49];

const LOGO_COLS = 24;
const LOGO_ROWS = 12;
const SLASH_START = 16;
const SLASH_WIDTH = 4;

// Satu sel = 2 karakter lebar, jadi tiap "piksel" tampil mendekati persegi.
const LETTERS = {
  A: ['..##.', '.####', '##.##', '#####', '##.##', '##.##', '##.##'],
  R: ['####.', '##.##', '####.', '##.##', '##.##', '##.##', '##.##'],
  C: ['.####', '##...', '##...', '##...', '##...', '##...', '.####'],
  H: ['##.##', '##.##', '##.##', '#####', '##.##', '##.##', '##.##'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  E: ['#####', '##...', '##...', '####.', '##...', '##...', '#####'],
};
const WORD = 'ARCHIE';

const fg = (p) => `\x1b[38;2;${p[0]};${p[1]};${p[2]}m`;
const bg = (p) => `\x1b[48;2;${p[0]};${p[1]};${p[2]}m`;
const RESET = '\x1b[0m';

function wordPixelMap() {
  const rows = 7;
  const grid = [];
  let col = 0;

  for (const letter of WORD) {
    const glyph = LETTERS[letter];
    for (let r = 0; r < rows; r += 1) {
      grid[r] = grid[r] || [];
      for (let c = 0; c < glyph[r].length; c += 1) {
        grid[r][col + c] = glyph[r][c] === '#';
      }
    }
    col += glyph[0].length + 1;
  }

  return { grid, width: col - 1, height: rows };
}

function renderWordmark() {
  const { grid, width, height } = wordPixelMap();
  const solid = (r, c) => Boolean(grid[r] && grid[r][c]);

  // Area luar siluet, dicari dengan flood fill. Dipakai agar bayangan tidak masuk ke lubang huruf.
  const outside = new Set();
  const key = (r, c) => `${r},${c}`;
  const stack = [[-2, -2]];
  const min = -2;
  const maxR = height + 2;
  const maxC = width + 2;

  while (stack.length) {
    const [r, c] = stack.pop();
    if (r < min || r > maxR || c < min || c > maxC) continue;
    if (solid(r, c)) continue;
    const k = key(r, c);
    if (outside.has(k)) continue;
    outside.add(k);
    stack.push([r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]);
  }

  const slash = (r, c) => {
    const metric = c + 2 * r;
    return metric >= SLASH_START && metric < SLASH_START + SLASH_WIDTH;
  };

  // Kolom pertama dan terakhir yang benar-benar ada tinta, supaya margin kiri art bukan ruang kosong glyph.
  let inkLeft = width;
  let inkRight = -1;
  for (let r = 0; r < height; r += 1) {
    for (let c = 0; c < width; c += 1) {
      if (solid(r, c)) {
        if (c < inkLeft) inkLeft = c;
        if (c > inkRight) inkRight = c;
      }
    }
  }
  if (inkRight < 0) {
    inkLeft = 0;
    inkRight = width - 1;
  }
  const from = inkLeft;
  const to = inkRight + 1;

  const lines = [];
  for (let r = min + 1; r <= maxR - 1; r += 1) {
    let line = '';
    for (let c = from; c <= to; c += 1) {
      if (solid(r, c)) line += `${fg(slash(r, c) ? ORANGE : CREAM)}██`;
      else if (outside.has(key(r, c)) && solid(r - 1, c - 1)) line += `${fg(SHADOW)}██`;
      else line += '  ';
    }
    lines.push(`${line}${RESET}`);
  }

  const visible = (line) => line.replace(/\x1b\[[0-9;]*m/g, '');
  while (lines.length && !visible(lines[0]).trim()) lines.shift();
  while (lines.length && !visible(lines[lines.length - 1]).trim()) lines.pop();
  return lines;
}

async function sampleLogo() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    defaultViewport: { width: 400, height: 400 },
  });
  const page = await browser.newPage();
  await page.goto('about:blank');

  const logoUrl = `data:image/png;base64,${fs.readFileSync(LOGO).toString('base64')}`;
  const cells = await page.evaluate(
    async (opts) => {
      const { logoUrl, COLS, ROWS } = opts;
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = logoUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = COLS;
      canvas.height = ROWS * 2;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, COLS, ROWS * 2);

      const data = ctx.getImageData(0, 0, COLS, ROWS * 2).data;
      const out = [];
      for (let r = 0; r < ROWS; r += 1) {
        const row = [];
        for (let c = 0; c < COLS; c += 1) {
          const top = ((r * 2) * COLS + c) * 4;
          const bottom = ((r * 2 + 1) * COLS + c) * 4;
          row.push([
            [data[top], data[top + 1], data[top + 2]],
            [data[bottom], data[bottom + 1], data[bottom + 2]],
          ]);
        }
        out.push(row);
      }
      return out;
    },
    { logoUrl, COLS: LOGO_COLS, ROWS: LOGO_ROWS }
  );

  await browser.close();
  return cells;
}

function renderLogo(cells) {
  const luma = (p) => p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11;
  const distance = (p, target) =>
    Math.abs(p[0] - target[0]) + Math.abs(p[1] - target[1]) + Math.abs(p[2] - target[2]);
  const tone = (p) => {
    if (luma(p) < 62) return null;
    return distance(p, ORANGE) < distance(p, CREAM) ? ORANGE : CREAM;
  };

  // Potong kolom kosong di kiri-kanan hasil sampling supaya logo menempel ke wordmark.
  let minCol = Infinity;
  let maxCol = -1;
  cells.forEach((row, r) => {
    row.forEach(([top, bottom], c) => {
      if (tone(top) || tone(bottom)) {
        if (c < minCol) minCol = c;
        if (c > maxCol) maxCol = c;
      }
    });
  });
  if (maxCol < minCol) {
    minCol = 0;
    maxCol = cells[0].length - 1;
  }

  return cells.map((row) => {
    let line = '';
    for (let c = minCol; c <= maxCol; c += 1) {
      const [topRaw, bottomRaw] = row[c];
      const top = tone(topRaw);
      const bottom = tone(bottomRaw);
      if (!top && !bottom) line += ' ';
      else if (top && bottom) line += `${fg(luma(topRaw) >= luma(bottomRaw) ? top : bottom)}█`;
      else if (top) line += `${fg(top)}▀`;
      else line += `${fg(bottom)}▄`;
    }
    return `${line}${RESET}`;
  });
}

function compose(wordRows, logoRows) {
  const visible = (line) => line.replace(/\x1b\[[0-9;]*m/g, '');
  const wordWidth = Math.max(...wordRows.map((line) => visible(line).length));
  const rows = Math.max(wordRows.length, logoRows.length);
  const wordOffset = Math.max(0, Math.floor((rows - wordRows.length) / 2));
  const logoOffset = Math.max(0, Math.floor((rows - logoRows.length) / 2));
  const content = [];

  for (let r = 0; r < rows; r += 1) {
    const word = wordRows[r - wordOffset] || '';
    const pad = ' '.repeat(Math.max(0, wordWidth - visible(word).length));
    const logo = logoRows[r - logoOffset] || '';
    content.push(`${word}${pad}  ${logo}`);
  }

  const width = Math.max(...content.map((line) => visible(line).length));
  return { lines: content, width: Math.max(width, 0) };
}

async function main() {
  const wordRows = renderWordmark();
  const logoRows = renderLogo(await sampleLogo());
  const { lines, width } = compose(wordRows, logoRows);

  const body = lines.map((line) => JSON.stringify(line)).join(',\n  ');
  const artFile = path.join(ROOT, 'lib', 'brand-art.js');
  fs.writeFileSync(
    artFile,
    `// Dibuat oleh tools/make-hero.js. Jangan diedit manual.\nmodule.exports = {\n  WIDTH: ${width},\n  HEIGHT: ${lines.length},\n  HERO: [\n  ${body}\n  ],\n};\n`,
    'utf8'
  );

  console.log(`art  : ${artFile}`);
  console.log(`ukuran: ${width} kolom x ${lines.length} baris`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
