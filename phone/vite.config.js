// Builds the app for the offline test APK: same screens and server code, with small stand-ins for Node's parts.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
const here = f => path.resolve(import.meta.dirname, f), app = process.argv.some(a => a.includes('apps/team')) ? 'team' : 'main';
export default defineConfig({
  plugins: [react(), { name: 'boot', enforce: 'pre', transform: (code, id) => id.endsWith(`apps/${app}/main.jsx`) ? `import ${JSON.stringify(here('boot.js'))};\n${code}` : null }],
  base: app === 'main' ? '/' : '/team/',
  resolve: { alias: { express: here('express.js'), 'node:crypto': here('crypto.js'), 'node:path': here('path.js') } },
  build: { outDir: here(app === 'main' ? '../dist/phone' : '../dist/phone/team'), emptyOutDir: true },
});
