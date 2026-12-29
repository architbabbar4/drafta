import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Link previews only work with full web addresses. The publishing workflow passes the site's address in as SITE_URL.
 *  Everywhere else this falls back to the folder the site was built for. */
const address = (): Plugin => {
  let base = './';
  return {
    name: 'site-address',
    configResolved(config) { base = config.base; },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%SITE%', process.env.SITE_URL ? process.env.SITE_URL.replace(/\/*$/, '/') : base) },
  };
};

/** A plain static site. Every model, font and script is loaded relative to `base`, so it works from any folder or address. */
export default defineConfig({
  base: './',
  plugins: [react(), address()],
  assetsInclude: ['**/*.glb', '**/*.bin'],
  build: { target: 'es2022', chunkSizeWarningLimit: 1300 },
});
