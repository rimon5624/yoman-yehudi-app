import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));
export default defineConfig({
  base: './',
  plugins: [preact()],
  define: {
    // CI passes the run number, so the app shows the same version as the APK (1.4.<run>)
    __APP_VERSION__: JSON.stringify(process.env.APP_BUILD ? pkg.version.split('.').slice(0, 2).join('.') + '.' + process.env.APP_BUILD : pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500, sourcemap: false },
  test: { environment: 'node' },
} as any);
