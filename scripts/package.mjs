import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const RELEASE = path.join(ROOT, 'release');

if (!fs.existsSync(path.join(DIST, 'manifest.json'))) {
  console.error('ERROR: dist/manifest.json not found. Run `npm run build` first.');
  process.exit(1);
}

fs.mkdirSync(RELEASE, { recursive: true });

const extZip = path.join(RELEASE, 'Sabaq-V3.zip');
const srcZip = path.join(RELEASE, 'Sabaq-V3-Source.zip');
if (fs.existsSync(extZip)) fs.unlinkSync(extZip);
if (fs.existsSync(srcZip)) fs.unlinkSync(srcZip);

// Use Python zipfile for reliable cross-platform ZIP creation with manifest.json at ZIP root
const pyScript = `
import os, zipfile
from pathlib import Path

root = Path(r"${ROOT}")
dist = Path(r"${DIST}")
ext_zip = Path(r"${extZip}")
src_zip = Path(r"${srcZip}")

with zipfile.ZipFile(ext_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for p in sorted(dist.rglob("*")):
        if p.is_file():
            zf.write(p, p.relative_to(dist).as_posix())

exclude_dirs = {"node_modules", "dist", "release", ".git", "__pycache__", "oewn_extracted"}
exclude_files = {"english-wordnet-2026-json.zip", "en_freq_raw.txt"}
with zipfile.ZipFile(src_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(root)
        if any(part in exclude_dirs for part in rel.parts):
            continue
        if p.name in exclude_files:
            continue
        zf.write(p, rel.as_posix())

print(f"Created {ext_zip.name}: {ext_zip.stat().st_size / (1024*1024):.2f} MB")
print(f"Created {src_zip.name}: {src_zip.stat().st_size / (1024*1024):.2f} MB")
`;

execFileSync('python', ['-c', pyScript], { stdio: 'inherit' });
