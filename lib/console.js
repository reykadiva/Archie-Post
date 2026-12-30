const readline = require('readline-sync');
const { execFileSync } = require('child_process');

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
};

const BANNER = [
  ' █████╗ ██████╗  ██████╗██╗  ██╗██╗███████╗',
  '██╔══██╗██╔══██╗██╔════╝██║  ██║██║██╔════╝',
  '███████║██████╔╝██║     ███████║██║█████╗',
  '██╔══██║██╔══██╗██║     ██╔══██║██║██╔══╝',
  '██║  ██║██║  ██║╚██████╗██║  ██║██║███████╗',
  '╚═╝  ╚═╝╚═╝  ╚═╝ ╚═════╝╚═╝  ╚═╝╚═╝╚══════╝',
];

// Console lama Windows PowerShell tidak selalu menghormati ESC[2J, jadi di sanalah kita pakai cls.
function clear() {
  if (!process.stdout.isTTY) return;
  if (process.platform === 'win32' && !process.env.WT_SESSION) {
    try {
      execFileSync('cmd', ['/c', 'cls'], { stdio: 'inherit', windowsHide: true, timeout: 4000 });
      return;
    } catch {
      // Lanjut ke escape ANSI kalau cls tidak bisa dipanggil.
    }
  }
  process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
}

function banner(subtitle) {
  clear();
  for (const line of BANNER) console.log(`${C.cyan}${line}${C.reset}`);
  console.log(`${C.dim}${subtitle}${C.reset}`);
}

function rule(char = '=') {
  console.log(`${C.dim}${char.repeat(58)}${C.reset}`);
}

function ask(prompt) {
  const answer = readline.question(`${prompt} `);
  return (answer || '').trim();
}

function wait(prompt = 'Enter untuk lanjut') {
  readline.question(`${C.dim}${prompt}${C.reset} `);
}

function ok(text) {
  console.log(`${C.green}[ok]${C.reset} ${text}`);
}

function warn(text) {
  console.log(`${C.yellow}[!]${C.reset} ${text}`);
}

function fail(text) {
  console.log(`${C.red}[x]${C.reset} ${text}`);
}

function info(text) {
  console.log(`${C.dim}${text}${C.reset}`);
}

module.exports = { C, clear, banner, rule, ask, wait, ok, warn, fail, info };
