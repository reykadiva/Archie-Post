const readline = require('readline');
const { C } = require('./console');

// Cukup sekali: memasang listener keypress berulang membuat tiap tombol terbaca berkali-kali.
readline.emitKeypressEvents(process.stdin);

function paint(text, color) {
  return `${C[color]}${text}${C.reset}`;
}

function rowsFor({ title, items, cursor, selected, single, hint }) {
  const help = single
    ? '↑↓ gerak · enter pilih · q batal'
    : '↑↓ gerak · spasi pilih · a semua · enter lanjut · q batal';
  const rows = [`${C.bold}${title}${C.reset}  ${C.dim}${hint || help}${C.reset}`, ''];
  items.forEach((item, index) => {
    const active = index === cursor;
    const on = selected.has(item.key);
    const mark = single ? (active ? '(•)' : '( )') : on ? '[x]' : '[ ]';
    const pointer = active ? '❯' : ' ';
    const label = `${pointer} ${mark} ${item.label}`;
    const note = item.note ? `   ${C.dim}${item.note}${C.reset}` : '';
    rows.push(active ? `${C.cyan}${label}${C.reset}${note}` : `${label}${note}`);
  });
  return rows;
}

function fallbackNumbers({ title, items, single }) {
  const readlineSync = require('readline-sync');
  console.log(title);
  items.forEach((item, index) => console.log(`  [${index + 1}] ${item.label}${item.note ? `  (${item.note})` : ''}`));
  const answer = readlineSync.question('Pilih nomor (pisahkan koma): ');
  const numbers = String(answer || '')
    .split(',')
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= items.length);
  if (!numbers.length) return null;
  return single ? [items[numbers[0] - 1].key] : numbers.map((n) => items[n - 1].key);
}

function interactive({ title, items, cursor = 0, preselect = [], single = false, hint }) {
  const selected = new Set(preselect);
  let index = Math.min(cursor, Math.max(0, items.length - 1));
  let drawn = 0;
  const out = process.stdout;

  const paintList = () => rowsFor({ title, items, cursor: index, selected, single, hint });

  const draw = (first) => {
    if (!first) out.write(`\x1b[${drawn}A\x1b[0J`);
    const rows = paintList();
    out.write(`${rows.join('\n')}\n`);
    drawn = rows.length;
  };

  process.stdin.setRawMode(true);
  process.stdin.resume();
  out.write('\x1b[?25l');
  draw(true);

  return new Promise((resolve) => {
    const cleanup = () => {
      process.stdin.removeListener('keypress', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      out.write('\x1b[?25h');
    };

    const finish = (value) => {
      cleanup();
      resolve(value);
    };

    const onKey = (str, key) => {
      key = key || {};
      if (key.ctrl && key.name === 'c') {
        cleanup();
        out.write('\x1b[?25h\n');
        process.exit(130);
      }
      if (key.name === 'escape' || str === 'q') {
        finish(null);
        return;
      }
      if (key.name === 'up') {
        index = (index - 1 + items.length) % items.length;
        draw();
        return;
      }
      if (key.name === 'down' || key.name === 'tab') {
        index = (index + 1) % items.length;
        draw();
        return;
      }
      if (key.name === 'space') {
        if (single) {
          selected.clear();
          selected.add(items[index].key);
        } else {
          const id = items[index].key;
          if (selected.has(id)) selected.delete(id);
          else selected.add(id);
        }
        draw();
        return;
      }
      if (str === 'a' && !single) {
        if (selected.size === items.length) selected.clear();
        else items.forEach((item) => selected.add(item.key));
        draw();
        return;
      }
      if (key.name === 'return') {
        if (single) {
          const key0 = items[index] ? items[index].key : null;
          finish(key0 ? [key0] : null);
          return;
        }
        finish(items.filter((item) => selected.has(item.key)).map((item) => item.key));
      }
    };

    process.stdin.on('keypress', onKey);
  });
}

async function multiSelect(options) {
  if (!process.stdin.isTTY) return fallbackNumbers(options);
  if (!options.items.length) return [];
  return interactive({ ...options, single: false });
}

async function selectOne(options) {
  if (!process.stdin.isTTY) {
    const picked = fallbackNumbers({ ...options, single: true });
    return picked ? picked[0] : null;
  }
  if (!options.items.length) return null;
  const picked = await interactive({ ...options, single: true });
  return picked ? picked[0] : null;
}

module.exports = { multiSelect, selectOne, paint };
