import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// two pages: the drive (index.html) and the office cat (cat.html), each with its own small bundle
export default defineConfig({
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), cat: resolve(__dirname, 'cat.html') } },
  },
});
