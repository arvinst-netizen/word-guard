import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const cst = new Date(Date.now() + 8 * 3600_000);
const pad = (n: number) => String(n).padStart(2, '0');
const buildId = `${cst.getUTCFullYear()}${pad(cst.getUTCMonth() + 1)}${pad(cst.getUTCDate())}-${pad(cst.getUTCHours())}${pad(cst.getUTCMinutes())}`;
const splitBuild = process.env.SPLIT_BUILD === '1';

// 默认输出单文件 HTML（100% 兼容当前 Oracle 零编译单文件拉取脚本，零白屏风险）。
// 在 Oracle 实例以 root 执行 server/upgrade-oracle-sync.sh 后，可在 deploy.yml 开启 SPLIT_BUILD=1
// 一键激活 5 KB 首屏 HTML + 独立缓存字体/词库块 + Phaser 懒加载拆包。
export default defineConfig({
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: splitBuild ? [] : [viteSingleFile()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: splitBuild ? 1800 : 3200,
    ...(splitBuild
      ? {
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.includes('node_modules/phaser')) return 'phaser';
                if (
                  (id.includes('/src/core/content/') || id.includes('\\src\\core\\content\\')) &&
                  !id.includes('exam-drills') &&
                  !id.includes('phrases-phonics')
                ) {
                  return 'curriculum';
                }
                if (id.includes('/src/game/fonts') || id.includes('\\src\\game\\fonts')) return 'fonts';
              },
            },
          },
        }
      : {}),
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
