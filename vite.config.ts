import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({command, mode}) => {
  // All connection settings come from the root .env file (never committed) or the
  // process environment. Nothing here falls back to a hard-coded host or port.
  const env = loadEnv(mode, process.cwd(), '');
  const backendUrl = (env.BACKEND_URL || '').replace(/\/+$/, '');
  if (command === 'serve' && !backendUrl) {
    throw new Error(
      'BACKEND_URL is not set. Add it to the root .env file, e.g. BACKEND_URL=http://<backend-host>:<BACKEND_PORT>',
    );
  }
  const frontendPort = env.FRONTEND_PORT ? Number(env.FRONTEND_PORT) : undefined;
  const disableHmr = env.DISABLE_HMR === 'true';

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: env.FRONTEND_HOST || undefined,
      port: frontendPort,
      strictPort: frontendPort !== undefined,
      // DISABLE_HMR=true turns off hot reload and file watching (useful while files are
      // being edited by automated tools, to avoid flicker and CPU churn).
      hmr: !disableHmr,
      watch: disableHmr ? null : {},
      proxy: backendUrl
        ? {
            '/api': {target: backendUrl, changeOrigin: true},
            '/ws': {target: backendUrl.replace(/^http/, 'ws'), ws: true, changeOrigin: true},
          }
        : undefined,
    },
  };
});
