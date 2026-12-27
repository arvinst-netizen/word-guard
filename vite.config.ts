import { defineConfig } from 'vite';

const cst = new Date(Date.now() + 8 * 3600_000);
const pad = (n: number) => String(n).padStart(2, '0');
const buildId = `${cst.getUTCFullYear()}${pad(cst.getUTCMonth() + 1)}${pad(cst.getUTCDate())}-${pad(cst.getUTCHours())}${pad(cst.getUTCMinutes())}`;

// v8.0 按需拆包构建：极速首屏 DOM 壳 + 独立长效缓存字体/词库块 + Phaser 战斗引擎懒加载
export default defineConfig({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/phaser')) return 'phaser';
          if (id.includes('/src/core/content/') || id.includes('\\src\\core\\content\\')) return 'curriculum';
          if (id.includes('/src/game/fonts') || id.includes('\\src\\game\\fonts')) return 'fonts';
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
