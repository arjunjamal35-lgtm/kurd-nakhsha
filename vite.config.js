// Production build: no source maps, minified and name-mangled, copyright banner on every file.
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

// writes /version.json from APP_VERSION in src/main.jsx, so open phones notice a new version
const APP_VERSION = /const APP_VERSION = '([^']+)'/.exec(readFileSync('src/main.jsx', 'utf8'))[1];
const versionFile = {
  name: 'kn-version',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: APP_VERSION }) }); },
};

const BANNER = '/*! Kurd Nakhsha — © Barzan Jamal. All rights reserved. Copying or reuse of this code is not permitted. */';

export default defineConfig({
  plugins: [versionFile],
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
