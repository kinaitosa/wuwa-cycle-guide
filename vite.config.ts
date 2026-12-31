import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  optimizeDeps: {
    entries: ['index.html'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react') || id.includes('zustand')) return 'vendor-react';
            return 'vendor-misc';
          }
          if (id.includes('src/data/combat_stats.json')) return 'data-combat';
          if (
            id.includes('src/data/resonators.json') ||
            id.includes('src/data/weapons.json') ||
            id.includes('src/data/echo_sets.json')
          ) {
            return 'data-catalog';
          }
          if (
            id.includes('src/data/rotations.json') ||
            id.includes('src/data/parties.json')
          ) {
            return 'data-rotations';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5175,
    strictPort: false,
  },
});
