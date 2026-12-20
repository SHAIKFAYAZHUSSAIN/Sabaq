import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const exe = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/pdf', 'Access-Control-Allow-Origin': '*' });
  res.end(fs.readFileSync(path.join(ROOT, 'test-documents', 'long-document.pdf')));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const profile = path.join(ROOT, '.pw-pages-' + Date.now());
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

  await page.goto(
    `chrome-extension://${extId}/reader.html?url=${encodeURIComponent(`http://127.0.0.1:${port}/long-document.pdf`)}`,
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(1200);

  const initial = await page.inputValue('input[aria-label="Current page"]');
  await page.evaluate(() => {
    const vp = document.querySelector('.r-viewport');
    const p5 = vp.querySelector('[data-page-number="5"]');
    p5.scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  await page.waitForTimeout(300);
  const at5 = await page.inputValue('input[aria-label="Current page"]');

  const debug10 = await page.evaluate(() => {
    const vp = document.querySelector('.r-viewport');
    const p10 = vp.querySelector('[data-page-number="10"]');
    p10.scrollIntoView({ behavior: 'instant', block: 'start' });
    vp.dispatchEvent(new Event('scroll'));
    const vr = vp.getBoundingClientRect();
    const pr = p10.getBoundingClientRect();
    return { vpTop: Math.round(vr.top), vpH: Math.round(vr.height), p10Top: Math.round(pr.top), p10Bot: Math.round(pr.bottom), scrollTop: Math.round(vp.scrollTop) };
  });
  await page.waitForTimeout(450);
  const at10 = await page.inputValue('input[aria-label="Current page"]');

  console.log(`Initial page: ${initial} | After scrolling to p5: ${at5} | After scrolling to p10: ${at10} | p10 rect:`, debug10);
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
