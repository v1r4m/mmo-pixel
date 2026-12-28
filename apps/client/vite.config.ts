import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: '../../assets',
  // 따로 발견되면 다시 묶으면서 three가 두 벌 실린다
  optimizeDeps: { include: ['three/webgpu', 'three/tsl'] },
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
});
