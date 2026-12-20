import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const SHOTS = path.join(ROOT, 'demo', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const exe = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

const browser = await chromium.launch({ executablePath: exe, headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(ROOT, 'web', 'index.html')).href, { waitUntil: 'load' });
await page.evaluate(async () => { await document.fonts.ready; });
await page.waitForTimeout(250);

const lightCheck = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
  overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  btnColor: getComputedStyle(document.querySelector('.nav-links a.btn-primary')).color,
  btnBg: getComputedStyle(document.querySelector('.nav-links a.btn-primary')).backgroundColor,
}));
await page.screenshot({ path: path.join(SHOTS, 'web-mobile-light.png') });

await page.click('#themeToggle');
await page.waitForTimeout(200);
const darkTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
await page.screenshot({ path: path.join(SHOTS, 'web-mobile-dark.png') });

console.log('Mobile 390x844 check:', { ...lightCheck, toggledDarkTheme: darkTheme });
await browser.close();
