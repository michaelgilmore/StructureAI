import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';

// Plain SPA, no SSR — same CORS-open HTTP API the Android app talks to
// (see aws-backend/infra/lib/api-stack.ts's corsPreflight: allowOrigins
// ['*']), configured via VITE_* env vars at build time (see .env.example).
export default defineConfig({
  plugins: [react()],
  // Exposes package.json's version to the app at build time (see
  // SettingsPage.tsx's "About" section) without bundling all of
  // package.json into the client — the global is declared in
  // src/vite-env.d.ts.
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    outDir: 'dist',
  },
});
