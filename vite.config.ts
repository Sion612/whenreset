import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  const offline = mode === 'offline';
  const name = offline ? 'tool' : demo || mode === 'options' || mode === 'tool' ? mode : 'content';
  const entry = demo ? 'demo/index.ts' : `src/${name}/index.ts`;
  return {
    publicDir: demo ? 'demo/static' : false,
    define: { __COMMUNITY__: JSON.stringify(mode === 'tool') },
    build: {
      target: 'chrome116',
      lib: {
        entry: resolve(entry),
        name: 'WhenReset',
        formats: ['iife'],
        fileName: () => `${name}.js`,
        cssFileName: name,
      },
      outDir: offline ? 'node_modules/.vite/whenreset-offline' : demo ? 'preview' : 'dist',
      emptyOutDir: name === 'content' || demo,
      sourcemap: false,
    },
  };
});
