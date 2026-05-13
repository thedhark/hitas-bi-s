import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const runtimeArtifactMatchers = [
  '/backend/data/',
  '/playwright-report/',
  '/test-results/',
  '/.tmp/',
];

const ignoreRuntimeArtifactsPlugin = () => ({
  name: 'ignore-runtime-artifacts',
  configureServer(server: { watcher: { unwatch: (paths: string[]) => void } }) {
    server.watcher.unwatch([
      path.resolve(rootDir, 'backend/data'),
      path.resolve(rootDir, 'playwright-report'),
      path.resolve(rootDir, 'test-results'),
      path.resolve(rootDir, '.tmp'),
    ]);
  },
  handleHotUpdate(ctx: { file: string }) {
    const normalizedFile = ctx.file.replace(/\\/g, '/');
    if (runtimeArtifactMatchers.some((segment) => normalizedFile.includes(segment))) {
      return [];
    }
    return undefined;
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');

  return {
    plugins: [react(), tailwindcss(), ignoreRuntimeArtifactsPlugin()],
    server: {
      port: 3000,
      watch: {
        ignored: [
          '**/backend/data/**',
          '**/playwright-report/**',
          '**/test-results/**',
          '**/.tmp/**'
        ],
      },
      proxy: {
        '/api': {
          target: env.VITE_BACKEND_PROXY_TARGET || 'http://localhost:4000',
          changeOrigin: true,
        },
      },
    }
  };
});
