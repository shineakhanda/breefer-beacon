import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const rootDir = resolve(import.meta.dirname, '..');

if (mode === 'start' && !existsSync(resolve(rootDir, 'packages/server/dist/index.js'))) {
  console.error('Build artifacts not found. Run "pnpm build" first, then "pnpm start".');
  process.exit(1);
}

const isWin = process.platform === 'win32';
const pnpmCmd = isWin ? 'pnpm.cmd' : 'pnpm';

const serverProc =
  mode === 'start'
    ? spawn('node', ['packages/server/dist/index.js'], {
        cwd: rootDir,
        stdio: 'inherit',
        env: process.env,
      })
    : spawn(pnpmCmd, ['--filter', '@breefer/server', 'exec', 'tsx', 'watch', 'src/index.ts'], {
        cwd: rootDir,
        stdio: 'inherit',
        shell: isWin,
        env: {
          ...process.env,
          BREEFER_SQLITE_PATH:
            process.env['BREEFER_SQLITE_PATH'] ?? resolve(rootDir, 'data/breefer.db'),
          BREEFER_POLICY_FILE:
            process.env['BREEFER_POLICY_FILE'] ?? resolve(rootDir, 'config/model-policy.yaml'),
        },
      });

const webArgs =
  mode === 'start'
    ? ['--filter', '@breefer/web', 'preview', '--port', '5173', '--host']
    : ['--filter', '@breefer/web', 'dev'];

const webProc = spawn(pnpmCmd, webArgs, {
  cwd: rootDir,
  stdio: 'inherit',
  shell: isWin,
  env: process.env,
});

function shutdown(signal) {
  serverProc.kill(signal);
  webProc.kill(signal);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

serverProc.on('exit', (code) => {
  if (code && code !== 0) {
    webProc.kill();
    process.exit(code);
  }
});

webProc.on('exit', (code) => {
  if (code && code !== 0) {
    serverProc.kill();
    process.exit(code);
  }
});
