import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: '../../assets',
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
});
