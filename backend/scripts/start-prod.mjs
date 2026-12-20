import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const backendDir = path.resolve(import.meta.dirname, '..');
const entry = path.join(backendDir, 'dist', 'server.js');

if (!existsSync(entry)) {
  console.error('Compiled server not found at dist/server.js. Run "npm run build" first.');
  process.exit(1);
}

process.env.NODE_ENV = 'production';
const require = createRequire(import.meta.url);
require(entry);
