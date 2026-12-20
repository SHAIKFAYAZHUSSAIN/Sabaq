import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const SHOTS = path.join(ROOT, 'demo', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const exe = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

// Serve test PDF locally
const server = http.createServer((req, res) => {
  const file = req.url?.includes('two-columns')
    ? 'research-paper-two-columns.pdf'
    : 'basic-english.pdf';
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(fs.readFileSync(path.join(ROOT, 'test-documents', file)));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const profile = path.join(ROOT, '.pw-reader-' + Date.now());
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: exe,
  headless: false,
  args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`, '--no-first-run'],
  viewport: { width: 1280, height: 820 },
});

try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  const extId = new URL(sw.url()).hostname;
  const page = await ctx.newPage();

  // 1. Empty state screenshot
  await page.goto(`chrome-extension://${extId}/reader.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(SHOTS, 'reader-01-empty.png') });

  // 2. Open real local PDF via ?url=
  await page.goto(
    `chrome-extension://${extId}/reader.html?url=${encodeURIComponent(`http://127.0.0.1:${port}/basic-english.pdf`)}`,
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(SHOTS, 'reader-02-opened-pdf.png') });

  // 3. Select "apprehension" inside PDF.js text layer and trigger floating س icon
  const selectedOk = await page.evaluate(() => {
    const spans = Array.from(document.querySelectorAll('.textLayer span'));
    const target = spans.find((s) => s.textContent?.includes('apprehension'));
    if (!target || !target.firstChild) return false;
    const text = target.textContent || '';
    const start = text.indexOf('apprehension');
    const r = document.createRange();
    r.setStart(target.firstChild, start);
    r.setEnd(target.firstChild, start + 'apprehension'.length);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    return true;
  });
  console.log('Selected word in PDF text layer:', selectedOk);
  await page.waitForTimeout(350);

  const clickedFloat = await page.evaluate(() => {
    const btn = document.querySelector('.r-float-icon');
    if (btn) { btn.click(); return true; }
    return false;
  });
  console.log('Clicked floating س icon inside PDF reader:', clickedFloat);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(SHOTS, 'reader-03-vocab-popup.png') });

  // 4. Switch to Sepia theme
  await page.selectOption('select[aria-label="Reading theme"]', 'sepia');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, 'reader-04-sepia.png') });

  // 5. Switch to Dark theme
  await page.selectOption('select[aria-label="Reading theme"]', 'dark');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, 'reader-05-dark.png') });

  // 6. Popup showing "Open PDF Reader"
  await page.setViewportSize({ width: 360, height: 540 });
  await page.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, 'reader-06-popup.png') });

  console.log('All سبق Reader screenshots saved to demo/screenshots/');
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
