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

const server = http.createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/pdf', 'Access-Control-Allow-Origin': '*' });
  res.end(fs.readFileSync(path.join(ROOT, 'test-documents', 'basic-english.pdf')));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const profile = path.join(ROOT, '.pw-zoom-' + Date.now());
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
  page.on('console', (m) => console.log('[CONSOLE]', m.type(), m.text()));
  page.on('pageerror', (e) => console.log('[PAGEERR]', e.message));

  await page.goto(
    `chrome-extension://${extId}/reader.html?url=${encodeURIComponent(`http://127.0.0.1:${port}/basic-english.pdf`)}`,
    { waitUntil: 'domcontentloaded' }
  );
  await page.waitForTimeout(1000);

  const measure = async (label) => {
    await page.waitForTimeout(350);
    return page.evaluate((lbl) => {
      const wrap = document.querySelector('.r-page-wrap');
      const canvas = wrap?.querySelector('canvas');
      const tl = wrap?.querySelector('.textLayer');
      const wr = wrap?.getBoundingClientRect();
      const cr = canvas?.getBoundingClientRect();
      const tr = tl?.getBoundingClientRect();
      return {
        label: lbl,
        wrapW: Number((wr?.width ?? 0).toFixed(2)),
        wrapH: Number((wr?.height ?? 0).toFixed(2)),
        canvasW: Number((cr?.width ?? 0).toFixed(2)),
        textLayerW: Number((tr?.width ?? 0).toFixed(2)),
      };
    }, label);
  };

  const results = [];
  for (const pct of ['100', '200', '50', '150', '300']) {
    await page.selectOption('select[aria-label="Zoom level"]', pct);
    const m = await measure(`${pct}%`);
    results.push(m);
    if (pct === '100' || pct === '200' || pct === '50') {
      await page.screenshot({ path: path.join(SHOTS, `zoom-${pct}.png`) });
    }
  }

  // Test manual 150% survives resize
  await page.selectOption('select[aria-label="Zoom level"]', '150');
  const beforeResize = await measure('150%-before-resize');
  await page.setViewportSize({ width: 960, height: 700 });
  const afterResize = await measure('150%-after-resize');

  // Test Fit Width adjusts on resize
  await page.click('button[title="Fit width (W)"]');
  const fitNarrow = await measure('fit-width-960');
  await page.setViewportSize({ width: 1400, height: 820 });
  const fitWide = await measure('fit-width-1400');

  // Verify word selection stays aligned at 200%
  await page.selectOption('select[aria-label="Zoom level"]', '200');
  await page.waitForTimeout(350);
  const selOk = await page.evaluate(() => {
    const spans = Array.from(document.querySelectorAll('.textLayer span'));
    const t = spans.find((s) => s.textContent?.includes('apprehension'));
    if (!t || !t.firstChild) return false;
    const s = t.textContent.indexOf('apprehension');
    const r = document.createRange();
    r.setStart(t.firstChild, s);
    r.setEnd(t.firstChild, s + 12);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    return sel.toString() === 'apprehension' && r.getClientRects().length > 0;
  });

  console.log('=== MEASURED PDF ZOOM DIMENSIONS ===');
  for (const r of [...results, beforeResize, afterResize, fitNarrow, fitWide]) {
    console.log(`${r.label.padEnd(20)} wrap=${r.wrapW}x${r.wrapH}  canvas=${r.canvasW}  textLayer=${r.textLayerW}`);
  }
  const r100 = results.find((x) => x.label === '100%');
  const r200 = results.find((x) => x.label === '200%');
  const r50 = results.find((x) => x.label === '50%');
  console.log(`Ratio 200%/100%: ${(r200.wrapW / r100.wrapW).toFixed(3)}x (expected 2.000x)`);
  console.log(`Ratio  50%/100%: ${(r50.wrapW / r100.wrapW).toFixed(3)}x (expected 0.500x)`);
  console.log(`Manual 150% preserved on resize: ${beforeResize.wrapW === afterResize.wrapW}`);
  console.log(`Fit-W expanded on wider window: ${fitWide.wrapW > fitNarrow.wrapW}`);
  console.log(`Selection aligned at 200%: ${selOk}`);
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
