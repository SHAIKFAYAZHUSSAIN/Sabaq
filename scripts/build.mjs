import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

console.log('Cleaning dist/ ...');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// Bundle extension scripts with esbuild
const common = {
  bundle: true,
  sourcemap: false,
  minify: true,
  target: 'chrome116',
  logLevel: 'info',
};

console.log('Bundling background service worker...');
await esbuild.build({
  ...common,
  entryPoints: [path.join(ROOT, 'src/background/index.ts')],
  outfile: path.join(DIST, 'background.js'),
  format: 'esm',
});

console.log('Bundling content script...');
await esbuild.build({
  ...common,
  entryPoints: [path.join(ROOT, 'src/content/index.ts')],
  outfile: path.join(DIST, 'content.js'),
  format: 'iife',
});

const uiPages = [
  { name: 'popup', entry: 'src/popup/main.tsx' },
  { name: 'dashboard', entry: 'src/dashboard/main.tsx' },
  { name: 'settings', entry: 'src/settings/main.tsx' },
  { name: 'onboarding', entry: 'src/onboarding/main.tsx' },
];

for (const page of uiPages) {
  console.log(`Bundling ${page.name} UI...`);
  await esbuild.build({
    ...common,
    entryPoints: [path.join(ROOT, page.entry)],
    outfile: path.join(DIST, `${page.name}.js`),
    format: 'esm',
    loader: { '.css': 'css' },
    external: ['./assets/fonts/*'],
    jsx: 'automatic',
  });
  // Inject CSS link if emitted
  const htmlSrc = path.join(ROOT, 'public', `${page.name}.html`);
  let html = fs.readFileSync(htmlSrc, 'utf-8');
  if (fs.existsSync(path.join(DIST, `${page.name}.css`))) {
    html = html.replace('</head>', `  <link rel="stylesheet" href="./${page.name}.css" />\n  </head>`);
  }
  fs.writeFileSync(path.join(DIST, `${page.name}.html`), html, 'utf-8');
}

// Copy manifest, official icons, and offline resources
console.log('Copying manifest.json, assets/, and resources/ ...');
fs.copyFileSync(path.join(ROOT, 'manifest.json'), path.join(DIST, 'manifest.json'));
copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));
copyDir(path.join(ROOT, 'resources'), path.join(DIST, 'resources'));

console.log('Build complete: dist/');
