import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Plain SPA, no SSR — same CORS-open HTTP API the Android app talks to
// (see aws-backend/infra/lib/api-stack.ts's corsPreflight: allowOrigins
// ['*']), configured via VITE_* env vars at build time (see .env.example).
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
  },
});
