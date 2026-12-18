import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from /FGrillion/, so production builds use that base.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/FGrillion/' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    // In dev, /api (including WebSockets) goes to `wrangler dev`.
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
}));
