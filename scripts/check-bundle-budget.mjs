import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(rootDir, 'packages', 'web', 'dist');

// Performance budgets for low-resource self-hosting (512 MB - 1 GB VPS friendly clients).
const BUDGETS = {
  entryJsGzipBytes: 180 * 1024,
  entryCssGzipBytes: 32 * 1024,
  totalJsGzipBytes: 320 * 1024,
  totalCssGzipBytes: 40 * 1024,
  totalAssetsRawBytes: 1.5 * 1024 * 1024,
  fontsRawBytes: 450 * 1024,
};

const FORBIDDEN_MARKERS = [
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'google-analytics.com',
  'googletagmanager.com',
  'posthog.com',
  'mixpanel.com',
  'segment.io',
  'sentry.io',
];

if (!existsSync(distDir)) {
  console.error('Web build output not found. Run "pnpm build" before "pnpm budget".');
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(distDir).map((file) => {
  const data = readFileSync(file);
  return {
    file,
    rel: relative(distDir, file).replaceAll('\\', '/'),
    data,
    rawBytes: statSync(file).size,
    gzipBytes: gzipSync(data).length,
  };
});

const html = files.find((f) => f.rel === 'index.html')?.data.toString('utf8') ?? '';
const entryAssets = new Set(
  [...html.matchAll(/(?:src|href)="\/?([^"]+)"/g)]
    .map((match) => match[1])
    .filter((value) => value && /\.(js|css)$/.test(value)),
);

const jsFiles = files.filter((f) => f.rel.endsWith('.js'));
const cssFiles = files.filter((f) => f.rel.endsWith('.css'));
const fontFiles = files.filter((f) => /\.(woff2?|ttf|otf)$/.test(f.rel));

const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);
const entryJs = jsFiles.filter((f) => entryAssets.has(f.rel));
const entryCss = cssFiles.filter((f) => entryAssets.has(f.rel));

const metrics = {
  entryJsGzipBytes: sum(entryJs.length > 0 ? entryJs : jsFiles, 'gzipBytes'),
  entryCssGzipBytes: sum(entryCss.length > 0 ? entryCss : cssFiles, 'gzipBytes'),
  totalJsGzipBytes: sum(jsFiles, 'gzipBytes'),
  totalCssGzipBytes: sum(cssFiles, 'gzipBytes'),
  totalAssetsRawBytes: sum(files, 'rawBytes'),
  fontsRawBytes: sum(fontFiles, 'rawBytes'),
};

const formatKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

let failed = false;
console.log('Breefer Beacon web performance budget');
console.log('-------------------------------------');
for (const [key, limit] of Object.entries(BUDGETS)) {
  const value = metrics[key];
  const ok = value <= limit;
  if (!ok) failed = true;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${key.padEnd(22)} ${formatKb(value).padStart(10)} / ${formatKb(limit).padStart(10)}`,
  );
}

for (const artifact of files) {
  if (!/\.(js|css|html)$/.test(artifact.rel)) continue;
  const text = artifact.data.toString('utf8');
  for (const marker of FORBIDDEN_MARKERS) {
    if (text.includes(marker)) {
      failed = true;
      console.error(`FAIL  forbidden CDN/telemetry reference "${marker}" in ${artifact.rel}`);
    }
  }
}

if (failed) {
  console.error('Budget check failed. Reduce bundle size or remove external references.');
  process.exit(1);
}

console.log(
  `PASS  assets                 ${String(files.length).padStart(10)}   ${formatKb(metrics.totalAssetsRawBytes)} total`,
);
