// Debug Threads topic field - strategy baru: inline composer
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
  
  console.log('Tunggu halaman ready...');
  await new Promise(r => setTimeout(r, 3000));
  
  // Screenshot 1
  await page.screenshot({ path: 'diagnostics/threads-debug-1-home.png' });
  
  // Klik field "Apa yang baru?" (inline composer)
  console.log('\n=== KLIK INLINE COMPOSER ===');
  const clicked = await page.evaluate(() => {
    const fields = [...document.querySelectorAll('div[contenteditable="true"]')];
    console.log('Found contenteditable:', fields.length);
    
    for (const field of fields) {
      const placeholder = field.getAttribute('data-placeholder') || field.getAttribute('aria-label') || '';
      console.log('Placeholder:', placeholder.slice(0, 50));
      
      if (/apa yang baru|what's new/i.test(placeholder)) {
        field.focus();
        field.click();
        return { clicked: true, placeholder };
      }
    }
    
    // Fallback: klik pertama
    if (fields[0]) {
      fields[0].focus();
      fields[0].click();
      return { clicked: true, placeholder: 'first field' };
    }
    
    return { clicked: false };
  });
  
  console.log('Result:', clicked);
  await new Promise(r => setTimeout(r, 3000));
  await page.screenshot({ path: 'diagnostics/threads-debug-2-focused.png' });
  
  // Cek semua input setelah focus
  console.log('\n=== INPUT FIELDS AFTER FOCUS ===');
  const inputs = await page.evaluate(() => {
    const all = [...document.querySelectorAll('input')];
    return all.map((inp, idx) => ({
      idx,
      type: inp.type,
      placeholder: inp.placeholder,
      ariaLabel: inp.getAttribute('aria-label'),
      visible: inp.offsetHeight > 0,
    }));
  });
  
  console.log(JSON.stringify(inputs, null, 2));
  
  // Test ketik di input[type=search] jika ada
  console.log('\n=== TEST KETIK TOPIC ===');
  const searchInputs = await page.$$('input[type="search"]');
  console.log('Found search inputs:', searchInputs.length);
  
  if (searchInputs.length > 0) {
    const inp = searchInputs[0];
    await inp.click();
    await new Promise(r => setTimeout(r, 500));
    await page.keyboard.type('zona uang', { delay: 100 });
    await new Promise(r => setTimeout(r, 3000));
    
    await page.screenshot({ path: 'diagnostics/threads-debug-3-after-type.png' });
    
    // Cek dropdown
    const dropdown = await page.evaluate(() => {
      const opts = [...document.querySelectorAll('[role="option"], [role="listitem"]')];
      return opts.map(o => ({
        text: o.innerText?.trim().slice(0, 80),
        visible: o.offsetHeight > 0,
      }));
    });
    
    console.log('Dropdown options:', JSON.stringify(dropdown, null, 2));
  }
  
  console.log('\n=== Jendela tetap terbuka untuk inspeksi manual ===');
  console.log('Tekan Ctrl+C untuk tutup\n');
  
})().catch(console.error);
