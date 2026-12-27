import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const app = ['delivery', 'team'].find(n => process.argv.some(a => a.includes(`apps/${n}`))) || 'main';
export default defineConfig({
  plugins: [react()],
  base: app === 'main' ? '/' : `/${app}/`,
  build: { outDir: path.resolve(import.meta.dirname, 'dist', app), emptyOutDir: true },
});
