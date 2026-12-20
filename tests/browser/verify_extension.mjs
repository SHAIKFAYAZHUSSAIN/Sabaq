import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const SHOTS = path.join(ROOT, 'demo', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const CHROME_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  console.error('No Chrome or Edge executable found.');
  process.exit(1);
}

// Serve demo/reading-sample.html on localhost
const server = http.createServer((req, res) => {
  const html = fs.readFileSync(path.join(ROOT, 'demo', 'reading-sample.html'), 'utf-8');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const testUrl = `http://127.0.0.1:${port}/`;

const userDataDir = path.join(ROOT, '.pw-profile-' + Date.now());
const context = await chromium.launchPersistentContext(userDataDir, {
  executablePath,
  headless: false,
  args: [
    `--disable-extensions-except=${DIST}`,
    `--load-extension=${DIST}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
  viewport: { width: 1200, height: 800 },
});

try {
  // Wait for service worker to register and grab extension ID
  let sw = context.serviceWorkers()[0];
  if (!sw) {
    sw = await context.waitForEvent('serviceworker', { timeout: 10000 });
  }
  const extId = new URL(sw.url()).hostname;
  console.log(`Loaded Sabaq unpacked extension ID: ${extId}`);

  // 1. Open local article page
  const page = await context.newPage();
  const externalRequests = [];
  page.on('request', (req) => {
    const u = req.url();
    if (/^https?:\/\//.test(u) && !u.startsWith(`http://127.0.0.1:${port}`)) {
      externalRequests.push(u);
    }
  });

  await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  // Select "apprehension" inside #p1
  await page.evaluate(() => {
    const p = document.getElementById('p1');
    const textNode = p.firstChild;
    const text = textNode.textContent;
    const start = text.indexOf('apprehension');
    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, start + 'apprehension'.length);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });

  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, '01-floating-icon.png') });

  // Click floating Sabaq icon inside Shadow DOM
  const clicked = await page.evaluate(() => {
    const root = document.querySelector('[data-sabaq-root="true"]');
    const btn = root?.shadowRoot?.querySelector('.sabaq-float');
    if (btn) { btn.click(); return true; }
    return false;
  });
  console.log('Floating Sabaq icon clicked:', clicked);

  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, '02-explanation-card.png') });

  // Verify card text
  const cardText = await page.evaluate(() => {
    const root = document.querySelector('[data-sabaq-root="true"]');
    return root?.shadowRoot?.querySelector('.sabaq-card')?.textContent ?? '';
  });
  console.log('Explanation card text snippet:', cardText.slice(0, 140));

  // Click "Explain more"
  await page.evaluate(() => {
    const root = document.querySelector('[data-sabaq-root="true"]');
    const btns = Array.from(root?.shadowRoot?.querySelectorAll('.sabaq-action-btn') ?? []);
    const more = btns.find((b) => b.textContent?.includes('Explain more'));
    more?.click();
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '03-explanation-expanded.png') });

  // 2. Capture extension pages
  const extPage = await context.newPage();
  await extPage.setViewportSize({ width: 360, height: 520 });
  await extPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: 'domcontentloaded' });
  await extPage.waitForTimeout(400);
  await extPage.screenshot({ path: path.join(SHOTS, '04-popup.png') });

  await extPage.setViewportSize({ width: 1120, height: 740 });
  await extPage.goto(`chrome-extension://${extId}/dashboard.html`, { waitUntil: 'domcontentloaded' });
  await extPage.waitForTimeout(400);
  await extPage.screenshot({ path: path.join(SHOTS, '05-dashboard.png') });

  await extPage.goto(`chrome-extension://${extId}/settings.html`, { waitUntil: 'domcontentloaded' });
  await extPage.waitForTimeout(400);
  await extPage.screenshot({ path: path.join(SHOTS, '06-settings.png') });

  await extPage.goto(`chrome-extension://${extId}/onboarding.html`, { waitUntil: 'domcontentloaded' });
  await extPage.waitForTimeout(600);
  await extPage.screenshot({ path: path.join(SHOTS, '07-onboarding.png') });

  console.log('External network requests observed:', externalRequests.length);
  if (externalRequests.length > 0) {
    console.warn('WARNING external requests:', externalRequests);
  }
  console.log('All real-browser screenshots saved to demo/screenshots/');
} finally {
  await context.close();
  server.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
