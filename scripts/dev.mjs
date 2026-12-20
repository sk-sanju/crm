import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const [nodeMajor] = process.versions.node.split('.').map(Number);
if (nodeMajor < 24) {
  console.error(`Node.js 24+ LTS is required (detected ${process.versions.node}).`);
  process.exit(1);
}

const rootDir = path.resolve(import.meta.dirname, '..');
const backendDir = path.join(rootDir, 'backend');
const frontendDir = path.join(rootDir, 'frontend');

const hasBackendEnvFile =
  existsSync(path.join(backendDir, '.env')) || existsSync(path.join(backendDir, '.env.local'));
const hasInlineBackendEnv =
  Boolean(process.env.DATABASE_URL || process.env.DATABASE) && Boolean(process.env.JWT_SECRET);

if (!hasBackendEnvFile && !hasInlineBackendEnv) {
  console.error(
    [
      'Missing backend configuration. Before running local dev:',
      '  1. Copy backend/.env.example to backend/.env',
      '  2. Set DATABASE_URL and a random JWT_SECRET (>= 32 bytes)',
      '  3. Optionally copy frontend/.env.example to frontend/.env',
    ].join('\n')
  );
  process.exit(1);
}

const tsxCli = path.join(backendDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const viteCli = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(tsxCli) || !existsSync(viteCli)) {
  console.error(
    'Dependencies are not installed. Run "npm ci" in both backend/ and frontend/ first.'
  );
  process.exit(1);
}

// Ignore child stdin in non-TTY / background runners so Vite and tsx do not block waiting for input.
const childStdio = process.stdin.isTTY ? 'inherit' : ['ignore', 'inherit', 'inherit'];

const children = [
  {
    name: 'backend',
    proc: spawn(process.execPath, [tsxCli, 'watch', 'src/server.ts', '--exclude', 'public/'], {
      cwd: backendDir,
      stdio: childStdio,
      shell: false,
    }),
  },
  {
    name: 'frontend',
    proc: spawn(process.execPath, [viteCli], {
      cwd: frontendDir,
      stdio: childStdio,
      shell: false,
    }),
  },
];

let shuttingDown = false;
let exitCode = 0;

function shutdown(reasonCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = reasonCode;

  for (const { proc } of children) {
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill('SIGTERM');
    }
  }

  setTimeout(() => {
    for (const { proc } of children) {
      if (proc.exitCode === null && proc.signalCode === null) {
        proc.kill('SIGKILL');
      }
    }
  }, 3000).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

let remaining = children.length;
for (const { name, proc } of children) {
  proc.on('error', (err) => {
    console.error(`[dev] Failed to start ${name}:`, err.message);
    shutdown(1);
  });

  proc.on('exit', (code, signal) => {
    remaining -= 1;
    if (!shuttingDown) {
      const failed = (code !== null && code !== 0) || Boolean(signal);
      if (failed) {
        console.error(`[dev] ${name} exited unexpectedly (code=${code}, signal=${signal}).`);
        shutdown(code || 1);
      } else {
        shutdown(0);
      }
    }
    if (remaining === 0) {
      process.exit(exitCode);
    }
  });
}
