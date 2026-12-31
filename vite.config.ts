import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { existsSync, renameSync, unlinkSync } from 'fs';
import { viteAccountingPlugin } from './server/accounting/viteAccountingPlugin';

/**
 * Renames dist/index.html -> dist/village.html at build time so Vercel's
 * filesystem check never short-circuits host-based rewrites on `/`
 * (ensuring flowerpowerpizza.com serves pizza.html and flowerpowervillage.com serves village.html).
 */
function multiHostHtmlPlugin(): Plugin {
  return {
    name: 'multi-host-html-rename',
    apply: 'build',
    closeBundle() {
      const distDir = resolve(__dirname, 'dist');
      const indexPath = resolve(distDir, 'index.html');
      const villagePath = resolve(distDir, 'village.html');
      if (existsSync(indexPath)) {
        if (existsSync(villagePath)) unlinkSync(villagePath);
        renameSync(indexPath, villagePath);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), viteAccountingPlugin(), multiHostHtmlPlugin()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pizza: resolve(__dirname, 'pizza.html'),
        dining: resolve(__dirname, 'dining.html'),
        kitchen: resolve(__dirname, 'kitchen.html'),
      },
    },
  },
  server: {
    port: 3000,
    cors: true,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Requested-With, content-type, Authorization',
    },
    watch: {
      ignored: ['**/dist/**', '**/.vercel/**', '**/.git/**', '**/.agents/**', '**/video_out/**', '**/scratch/**'],
    },
    proxy: {
      '/api-octorate': {
        target: 'https://api.octorate.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/api-octorate/, ''),
      },
    },
  },
  preview: {
    port: 4173,
  },
});

