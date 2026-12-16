// Production build: no source maps, minified and name-mangled, copyright banner on every file.
import { defineConfig } from 'vite';

const BANNER = '/*! Kurd Nakhsha — © Barzan Jamal. All rights reserved. Copying or reuse of this code is not permitted. */';

export default defineConfig({
  esbuild: { jsx: 'automatic', legalComments: 'none' },
  build: {
    sourcemap: false,
    minify: 'esbuild',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        banner: BANNER,
        entryFileNames: 'assets/[hash].js',
        chunkFileNames: 'assets/[hash].js',
        assetFileNames: 'assets/[hash][extname]',
      },
    },
  },
});
