// npm run build:server -> dist-server/index.js: the server with all it needs in one file.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: { ssr: 'server/index.ts', outDir: 'dist-server', emptyOutDir: true, target: 'node24', rolldownOptions: { output: { entryFileNames: 'index.js' } } },
});
