import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  devToolbar: { enabled: false },
  site: process.env.SITE_URL || undefined,
  integrations: [react()],
  adapter: node({ mode: 'standalone' }),
  vite: { plugins: [tailwindcss()] },
});
