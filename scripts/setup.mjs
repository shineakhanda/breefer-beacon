import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..');
const envExamplePath = resolve(rootDir, '.env.example');
const envPath = resolve(rootDir, '.env');
const dataDir = resolve(rootDir, 'data');

mkdirSync(dataDir, { recursive: true });

if (existsSync(envPath)) {
  console.log('.env already exists; leaving it untouched.');
} else if (existsSync(envExamplePath)) {
  const generatedKey = randomBytes(32).toString('hex');
  const template = readFileSync(envExamplePath, 'utf8');
  const populated = template.replace(
    /^BREEFER_MASTER_KEY=.*$/m,
    `BREEFER_MASTER_KEY=${generatedKey}`,
  );
  writeFileSync(envPath, populated, 'utf8');
  console.log('Created .env with a newly generated 32-byte BREEFER_MASTER_KEY.');
} else {
  console.warn('.env.example not found; skipping .env creation.');
}

console.log(`Data directory ready: ${dataDir}`);
console.log('Next steps:');
console.log('  1. pnpm install');
console.log('  2. pnpm build');
console.log('  3. pnpm dev     (hot reload)  OR  pnpm start  (production build)');
