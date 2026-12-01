import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: { port: 5180, strictPort: true, host: true, proxy: { '/api': 'http://localhost:8090' } },
  preview: { port: 5181, strictPort: true, host: true },
});
