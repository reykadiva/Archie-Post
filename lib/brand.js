const art = require('./brand-art');
const { C } = require('./console');

const CREAM = 'f4ede0';
const ORANGE = 'f5a623';
const MUTED = '8a8578';

// Ruang kosong di dalam kotak, kiri dan kanan sama besar supaya art tidak menempel ke garis.
const INNER_PAD = 3;
const FRAME_WIDTH = art.WIDTH + INNER_PAD * 2;

function ansi(hex, mode = 38) {
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return `\x1b[${mode};2;${r};${g};${b}m`;
}

const paint = {
  cream: (text) => `${ansi(CREAM)}${text}${C.reset}`,
  orange: (text) => `${ansi(ORANGE)}${text}${C.reset}`,
  muted: (text) => `${ansi(MUTED)}${text}${C.reset}`,
};

const space = (count) => ' '.repeat(count);

function hero() {
  const columns = process.stdout.columns || 0;
  const needed = FRAME_WIDTH + 4;
  if (columns > 0 && columns < needed) {
    console.log(`  ${paint.cream('ARCHIE')} ${paint.muted('· ArkPrem Post Console')}`);
    return false;
  }

  const edge = paint.muted('─'.repeat(FRAME_WIDTH));
  console.log(`  ${paint.muted('┌')}${edge}${paint.muted('┐')}`);
  for (const row of art.HERO) {
    console.log(`  ${paint.muted('│')}${space(INNER_PAD)}${row}${space(INNER_PAD)}${paint.muted('│')}`);
  }
  console.log(`  ${paint.muted('└')}${edge}${paint.muted('┘')}`);
  return true;
}

function wordmarkLine(version) {
  const left = `  ${paint.cream('Welcome to ARCHIE')}`;
  const right = `${paint.muted(`v${version}`)}  `;
  const total = FRAME_WIDTH + 4;
  const gap = Math.max(2, total - visibleLength(left) - visibleLength(right));
  console.log(`${left}${' '.repeat(gap)}${right}`);
}

function visibleLength(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, '').length;
}

function heroBlock(version) {
  wordmarkLine(version || '1.0.0');
  hero();
  console.log(`  ${paint.muted('ArkPrem Post Console · Chrome non-headless · akun sendiri')}`);
}

module.exports = { hero, heroBlock, wordmarkLine, paint, ansi, CREAM, ORANGE, MUTED };
