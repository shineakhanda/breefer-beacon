import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

const LOCALES_DIR = resolve(__dirname, '../../locales');
const STATIC_LOCALES = new Set(['en', 'ar']);

function localeAssetsPlugin(): Plugin {
  const localeFiles = () =>
    readdirSync(LOCALES_DIR).filter((file) => file.endsWith('.json') && file !== 'languages.json');

  return {
    name: 'breefer-locale-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0] ?? '';
        if (!path.startsWith('/locales/')) {
          next();
          return;
        }
        const file = decodeURIComponent(path.slice('/locales/'.length));
        if (!/^[A-Za-z0-9-]+\.json$/.test(file) || file === 'languages.json') {
          next();
          return;
        }
        try {
          const content = readFileSync(resolve(LOCALES_DIR, file));
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(content);
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const file of localeFiles()) {
        const code = file.slice(0, -'.json'.length);
        if (STATIC_LOCALES.has(code)) continue;
        this.emitFile({
          type: 'asset',
          fileName: `locales/${file}`,
          source: readFileSync(resolve(LOCALES_DIR, file)),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), localeAssetsPlugin()],
  resolve: {
    alias: {
      '@locales': LOCALES_DIR,
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
