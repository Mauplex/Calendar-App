import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      // prompt: main.js decides when to reload into a new version (see src/appUpdate.js).
      registerType: 'prompt',
      // No runtimeCaching: Dropbox API calls always go straight to the network.
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        navigateFallback: 'index.html',
      },
      manifest: {
        name: 'Calendar',
        short_name: 'Calendar',
        description: 'Calendar with to-dos, printable months and Dropbox sync',
        display: 'standalone',
        background_color: '#15181c',
        theme_color: '#15181c',
        start_url: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['fake-indexeddb/auto'],
  },
})
