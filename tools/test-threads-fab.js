// Test klik tombol Utas baru langsung
const pptr = require('puppeteer-core');
const path = require('path');

(async () => {
  const browser = await pptr.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: false,
    defaultViewport: { width: 1440, height: 900 },
    userDataDir: path.join(__dirname, '../profiles/chrome'),
    args: ['--no-default-browser-check'],
  });

  const page = (await browser.pages())[0];
  await page.goto('https://www.threads.com/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 3000));
  
  console.log('\n=== CARI TOMBOL UTAS BARU ===');
  
  const result = await page.evaluate(() => {
    const triggers = ['Utas baru', 'New thread', 'Start a thread', 'Mulai thread', 'Thread baru'];
    const nodes = [...document.querySelectorAll('button, [role="button"], div, span, a')];
    const candidates = [];
    
    for (const node of nodes) {
      const text = (node.innerText || '').trim();
      const box = node.getBoundingClientRect();
      
      // Cek apakah mengandung trigger words (case insensitive, partial match)
      const matchesTrigger = triggers.some(t => text.toLowerCase().includes(t.toLowerCase()));
      
      if (matchesTrigger && box.width > 20) {
        candidates.push({
          text: text.slice(0, 100),
          tag: node.tagName,
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.width),
          height: Math.round(box.height),
          isBottomLeft: box.x < 300 && box.y > window.innerHeight - 200,
        });
      }
    }
    
    return { candidates, windowHeight: window.innerHeight };
  });
  
  console.log('Window height:', result.windowHeight);
  console.log('\nCandidates found:', result.candidates.length);
  console.log(JSON.stringify(result.candidates, null, 2));
  
  // Klik yang pertama bottomLeft
  const toClick = result.candidates.find(c => c.isBottomLeft);
  if (toClick) {
    console.log('\nKlik tombol di:', toClick.x, toClick.y);
    await page.mouse.click(toClick.x + 20, toClick.y + 20);
    await new Promise(r => setTimeout(r, 3000));
    
    const hasDialog = await page.evaluate(() => {
      return Boolean(document.querySelector('div[role="dialog"]'));
    });
    
    console.log('Dialog muncul:', hasDialog);
    await page.screenshot({ path: 'diagnostics/threads-after-fab-click.png' });
  } else {
    console.log('\nTidak ada bottomLeft button!');
  }
  
  console.log('\n=== Jendela tetap terbuka ===\n');
  
})().catch(console.error);
