import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.API_URL || 'http://localhost:8098';

export default defineConfig({
  plugins: [react()],
  server: { port: 5175, proxy: { '/api': API } },
});
