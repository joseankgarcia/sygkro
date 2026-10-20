import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  console.log('[Build] Supabase validation:', {
  urlPresent: Boolean(process.env.VITE_SUPABASE_URL),
  keyPresent: Boolean(process.env.VITE_SUPABASE_PUBLISHABLE_KEY),
  urlUsesHttps: (
    process.env.VITE_SUPABASE_URL || ''
  ).trim().startsWith('https://'),
  urlContainsPlaceholder: (
    process.env.VITE_SUPABASE_URL || ''
  ).includes('your-project'),
});
  return {
    plugins: [
      react(),
      tailwindcss(),

      VitePWA({
        registerType: 'autoUpdate',

        // manifest.json is already supplied from /public
        manifest: false,

        devOptions: {
          enabled: false,
        },

        workbox: {
          globPatterns: [
            '**/*.{js,css,html,ico,png,svg,webp,woff,woff2}',
          ],

          // Gives Workbox a valid runtime cache even if its
          // precache glob unexpectedly resolves to zero files.
          runtimeCaching: [
            {
              // Authenticated Supabase responses must never enter a shared cache.
              urlPattern: ({ url }) => url.origin === self.location.origin,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'catering-runtime-cache',
                networkTimeoutSeconds: 10,
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],

    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },

    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
