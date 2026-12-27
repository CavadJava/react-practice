import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // community-service runs locally on :8095 (see community-service/README.md)
    proxy: { '/api/community': 'http://127.0.0.1:8095' },
  },
});
