// npm run build        -> dist/: the folder build, for shipping (itch.io, a website)
// npm run build:single -> dist-single/index.html: one file with everything
//                         inlined, which every check opens from disk
// Vitest reads the test block; Playwright has its own config.
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works from any folder, itch.io included.
  base: './',
  // Assets are imported in the code (new URL('../assets/x.png', import.meta.url)),
  // so Vite hashes them and the single file inlines them. public/ holds only what a
  // phone looks for by name to install the game; the single file goes without it.
  publicDir: mode === 'single' ? false : 'public',
  plugins: mode === 'single' ? [viteSingleFile(), { name: 'no-install', transformIndexHtml: (html: string) => html.replace(/<link rel="(icon|apple-touch-icon|manifest)"[^>]*>\n/g, '') }] : [],
  // The game's page only: other pages in the project (one-shots in prototypes/)
  // are not scanned for packages.
  optimizeDeps: { entries: ['index.html'] },
  // With the game server also running (npm run server), rooms work here too. The server only takes pages
  // whose Origin is the Host they call: the proxy passes both on as they came, on this computer or on a
  // phone. So no changeOrigin here (nor the short form '/jogo': 'ws://…', which turns it on).
  server: { proxy: { '/jogo': { target: 'ws://localhost:8080', ws: true } } },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    emptyOutDir: true,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
}));
