import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // platform-identity-service (accounts) — must come before the generic /api rule.
      // In production Caddy proxies /api/v1/* the same way (same-origin, no CORS).
      '/api/v1': { target: 'https://identity.myteslahubs.com', changeOrigin: true, secure: true },
      '/api': 'http://localhost:8091',
    },
  },
});
