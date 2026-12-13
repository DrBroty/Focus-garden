import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  envDir: path.resolve(__dirname, '..'),
  server: {
    port: 5173,
    allowedHosts: true, // nötig für den Cloudflare-Tunnel beim Testen in Discord
    hmr: { clientPort: 443 },
    fs: { allow: [path.resolve(__dirname, '..')] },
    proxy: {
      '/api': 'http://localhost:3001',
      '/ws': { target: 'ws://localhost:3001', ws: true },
    },
  },
});
