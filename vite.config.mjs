import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['favicon.svg', 'apple-touch-icon-v2.png'],
        manifest: {
          name: 'WatchIt',
          short_name: 'WatchIt',
          description: 'AI Movie Recommendations & Smart Film Discovery',
          display: 'standalone',
          background_color: '#0c0b0b',
          theme_color: '#0c0b0b',
          start_url: '/',
          scope: '/',
          orientation: 'portrait',
          icons: [
            {
              src: '/pwa-192x192-v2.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512-v2.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512-v2.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          // Never serve the SPA shell for backend API calls or static crawler files.
          navigateFallbackDenylist: [/^\/api/, /^\/__/, /^\/(robots\.txt|sitemap\.xml|llms\.txt)$/],
          runtimeCaching: [
            {
              // Workbox tests RegExp urlPatterns against the full url.href (https://host/api/...),
              // so a `^\/api` regex would never match. Match on url.pathname via a callback instead.
              urlPattern: ({sameOrigin, url}) =>
                sameOrigin && /^\/api(\/|$)/.test(url.pathname),
              handler: 'NetworkOnly',
            },
          ],
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            const normalized = id.replace(/\\/g, '/');
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              normalized.includes('/node_modules/framer-motion/') ||
              normalized.includes('/node_modules/motion/') ||
              normalized.includes('/node_modules/motion-dom/') ||
              normalized.includes('/node_modules/motion-utils/')
            ) {
              return 'vendor-motion';
            }
            if (
              normalized.includes('/node_modules/firebase/') ||
              normalized.includes('/node_modules/@firebase/')
            ) {
              return 'vendor-firebase';
            }
            if (normalized.includes('/node_modules/lucide-react/')) {
              return 'vendor-lucide';
            }
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
