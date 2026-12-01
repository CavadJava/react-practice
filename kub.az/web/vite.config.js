import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.API_URL || 'http://localhost:8099';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { '/api': API },
    fs: { allow: ['..'] }, // lets the app import ../script/kub-search.js
  },
});
