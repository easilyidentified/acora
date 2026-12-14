import { defineConfig, build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

const resolve = { alias: { '@': path.resolve(import.meta.dirname, 'src') } }; // shadcn 부품 경로 (components.json)

// 저장한 대화 속 요소(HTML 아티팩트)가 불러 쓰는 그리기 코드 한 벌 (T5 V6): dist/lib/acora-ui.js · acora-ui.css
// 앱 빌드(dist를 비움)가 끝난 뒤 이어서 = `npx vite build` 하나로 둘 다. 아티팩트 CSP가 /lib/만 허용 → 한 파일(IIFE)에 React·요소 코드·Tailwind를 묶음
const artifactLib = {
  name: 'acora-artifact-lib',
  apply: 'build',
  async closeBundle() {
    await build({
      configFile: false, publicDir: false, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve,
      define: { 'process.env.NODE_ENV': '"production"' }, // 라이브러리 빌드는 이 값을 바꾸지 않음 → 브라우저에서 process 없음
      build: {
        outDir: path.resolve(import.meta.dirname, 'dist/lib'), emptyOutDir: false,
        lib: { entry: path.resolve(import.meta.dirname, 'src/genui/artifact.jsx'), formats: ['iife'], name: 'AcoraUi', fileName: () => 'acora-ui.js', cssFileName: 'acora-ui' },
        rollupOptions: { output: { inlineDynamicImports: true } }, // 차트 등 나중 불러오기도 한 파일 안에
      },
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), artifactLib],
  resolve,
  build: {
    outDir: 'dist',
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4310',
        changeOrigin: true
      }
    }
  }
});
