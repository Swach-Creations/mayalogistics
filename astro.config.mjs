import { defineConfig } from 'astro/config';

import react from '@astrojs/react';

import tailwind from '@astrojs/tailwind';

// https://astro.build/config
export default defineConfig({
  site: process.env.SITE_ORIGIN,
  vite: { server: { proxy: { '/api': 'http://localhost:3001' } } },
  integrations: [
    react(),
    tailwind({
      applyBaseStyles: false,
    }),
  ],
});
