import { defineConfig } from 'astro/config';

import react from '@astrojs/react';

import tailwind from '@astrojs/tailwind';

// https://astro.build/config
export default defineConfig({
  site: process.env.SITE_ORIGIN || (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL
    : undefined),
  vite: {
    server: {
      proxy: {
        // Vite serves the shared tracking options as a client module in development.
        '^/api/(?!tracking-options[.]json(?:[?]|$))': 'http://localhost:3001',
      },
    },
  },
  integrations: [
    react(),
    tailwind({
      applyBaseStyles: false,
    }),
  ],
});
