const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function between(range) {
  const [min, max] = range;
  return Math.floor(min + Math.random() * (max - min + 1));
}

async function pause(range) {
  await sleep(between(range));
}

async function typeText(page, text, timing) {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) {
      await page.keyboard.press('Enter');
      await pause(timing.lineDelayMs);
    }
    const line = lines[i];
    let cursor = 0;
    while (cursor < line.length) {
      const size = 2 + Math.floor(Math.random() * 4);
      await page.keyboard.type(line.slice(cursor, cursor + size));
      cursor += size;
      await sleep(between(timing.typeDelayMs));
    }
  }
}

async function moveAndClick(page, x, y) {
  const wobbleX = x + (Math.random() * 6 - 3);
  const wobbleY = y + (Math.random() * 6 - 3);
  await page.mouse.move(wobbleX, wobbleY, { steps: 8 + Math.floor(Math.random() * 8) });
  await sleep(60 + Math.random() * 140);
  await page.mouse.click(wobbleX, wobbleY);
}

module.exports = { sleep, between, pause, typeText, moveAndClick };
