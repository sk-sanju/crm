import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLACEHOLDER_RE = /(your_backend_url_server|your_url_backend_server)/i;

function validateBackendServerUrl(raw: string | undefined): string {
  const value = String(raw ?? '').trim();
  if (!value || PLACEHOLDER_RE.test(value)) {
    throw new Error(
      'Production build failed: VITE_BACKEND_SERVER is required (e.g. "https://api.example.com/" or "/"). Copy frontend/.env.example to frontend/.env or pass VITE_BACKEND_SERVER in the environment.'
    );
  }
  if (value !== '/' && !/^https?:\/\//i.test(value)) {
    throw new Error(
      `Production build failed: VITE_BACKEND_SERVER ("${value}") must be "/" or an http(s):// URL.`
    );
  }
  return value;
}

function requireBackendServerOnBuild(): Plugin {
  return {
    name: 'require-backend-server-on-build',
    configResolved(config) {
      if (config.command !== 'build') return;
      const modeEnv = loadEnv(config.mode, config.envDir || process.cwd(), 'VITE_');
      const backendServer = process.env.VITE_BACKEND_SERVER ?? modeEnv.VITE_BACKEND_SERVER;
      validateBackendServerUrl(backendServer);
    },
  };
}

// Proxy settings only apply to the dev server, which runs in "development" mode.
const devEnv = { ...loadEnv('development', process.cwd(), 'VITE_'), ...process.env };
const proxy_url =
  devEnv.VITE_DEV_REMOTE === 'remote'
    ? validateBackendServerUrl(devEnv.VITE_BACKEND_SERVER)
    : 'http://localhost:8888/';

// Must stay an inline defineConfig({...}) default export so tooling such as Wrangler can read it.
export default defineConfig({
  base: '/',
  plugins: [requireBackendServerOnBuild(), react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: proxy_url,
        changeOrigin: true,
        secure: false,
      },
      '/download': {
        target: proxy_url,
        changeOrigin: true,
        secure: false,
      },
      '/public': {
        target: proxy_url,
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
