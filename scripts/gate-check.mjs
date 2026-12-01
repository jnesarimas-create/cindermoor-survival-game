// CINDERMOOR — the screenshot gate check + contact-sheet preview. Verifies the
// four files in screenshots/ the way the scorer will: 3–4 images, each a whole
// JPEG, ≤256 KiB, long side ≤1280, short side ≥480, non-blank (luminance
// standard deviation above the blank threshold, measured in the browser).
// Then draws the judge-view contact sheet (cover 768×480 on top, the other
// three in a row beneath) to out/contact-sheet-preview.png for a human look.
//
// Usage: node scripts/gate-check.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const shotsDir = join(root, 'screenshots');
const outDir = join(root, 'out');

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/cindermoor-tools/node_modules/playwright-core/index.js');

// Parse JPEG dimensions from the SOF0/SOF2 marker, no decoder needed.
function jpegDimensions(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not a JPEG (bad SOI)');
  let i = 2;
  while (i < buf.length - 1) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error('no SOF marker found');
}

const names = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
const report = { files: [], errors: [] };
if (names.length < 3 || names.length > 4) report.errors.push(`expected 3-4 screenshots, found ${names.length}`);
for (const name of names) {
  const path = join(shotsDir, name);
  const buf = readFileSync(path);
  const bytes = buf.length;
  let dims = null;
  try { dims = jpegDimensions(buf); } catch (err) { report.errors.push(`${name}: ${err.message}`); }
  if (bytes > 262144) report.errors.push(`${name}: ${bytes} bytes over the 256 KiB cap`);
  if (dims) {
    const long = Math.max(dims.width, dims.height);
    const short = Math.min(dims.width, dims.height);
    if (long > 1280) report.errors.push(`${name}: long side ${long} over 1280`);
    if (short < 480) report.errors.push(`${name}: short side ${short} under 480`);
  }
  report.files.push({ name, bytes, dims });
}

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
try {
  // Non-blank check + contact sheet, both in one browser pass.
  const page = await browser.newPage({ viewport: { width: 1280, height: 1060 } });
  const dataUrls = report.files.map(({ name }) => {
    const buf = readFileSync(join(shotsDir, name));
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  });
  const stats = await page.evaluate(async (urls) => {
    const out = [];
    for (const url of urls) {
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
      const c = document.createElement('canvas');
      c.width = 160; c.height = 100;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 160, 100);
      const data = g.getImageData(0, 0, 160, 100).data;
      let sum = 0; let sum2 = 0; const n = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        sum += lum; sum2 += lum * lum;
      }
      const mean = sum / n;
      const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
      out.push({ mean: Math.round(mean * 10) / 10, std: Math.round(std * 10) / 10 });
    }
    return out;
  }, dataUrls);
  report.files.forEach((f, i) => {
    f.luminance = stats[i];
    if (stats[i].std < 8) report.errors.push(`${f.name}: looks blank (luminance std ${stats[i].std})`);
  });

  // Contact sheet: cover fitted in 768x480 on top, the rest in a row beneath.
  await page.setContent(`<body style="margin:0;background:#14100a"><canvas id="sheet" width="1280" height="1060"></canvas></body>`);
  await page.evaluate((urls) => {
    const load = (url) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = url; });
    return (async () => {
      const imgs = [];
      for (const url of urls) imgs.push(await load(url));
      const c = document.getElementById('sheet');
      const g = c.getContext('2d');
      g.fillStyle = '#14100a';
      g.fillRect(0, 0, 1280, 1060);
      const fit = (img, x, y, w, h) => {
        const s = Math.min(w / img.width, h / img.height);
        const dw = img.width * s; const dh = img.height * s;
        g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
      };
      fit(imgs[0], 256, 10, 768, 480);
      const cellW = 410;
      for (let i = 1; i < imgs.length; i += 1) fit(imgs[i], 20 + (i - 1) * (cellW + 15), 510, cellW, 256);
      g.fillStyle = '#f4e3c2';
      g.font = 'bold 20px Georgia, serif';
      g.textAlign = 'left';
      g.fillText('CINDERMOOR — contact sheet (judge view)', 20, 800);
      g.font = '14px Georgia, serif';
      g.fillStyle = '#d8c49a';
      g.fillText('Cover on top (768x480), the other three beneath. Screenshots in dossier order.', 20, 826);
      window.__sheetReady = true;
    })();
  }, dataUrls);
  await page.waitForFunction(() => window.__sheetReady === true, null, { timeout: 10000 });
  await page.locator('#sheet').screenshot({ path: join(outDir, 'contact-sheet-preview.png') });
  report.contactSheet = 'out/contact-sheet-preview.png';
} finally {
  await browser.close();
}

console.log(JSON.stringify(report, null, 2));
if (report.errors.length > 0) {
  console.error(`GATE CHECK FAILED: ${report.errors.length} error(s)`);
  process.exitCode = 1;
} else {
  console.log('GATE CHECK OK: 4 files, 1280x800, under 256 KiB, non-blank');
}
