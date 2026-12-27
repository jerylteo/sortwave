import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self'", "worker-src 'self'",
  "connect-src 'self' https://api.spotify.com https://accounts.spotify.com", "base-uri 'none'", "form-action 'none'",
].join('; ');

/** What a shared link shows. It needs the full address of the site, so it is left out when SITE_URL is not set. */
const linkPreview: Plugin = {
  name: 'link-preview',
  transformIndexHtml: (_, { path }) => {
    const site = process.env.SITE_URL?.replace(/\/$/, '');
    if (!site || path !== '/index.html') return [];
    const tags = {
      'og:type': 'website', 'og:title': 'Sortwave: your Spotify library by genre', 'og:url': `${site}/`,
      'og:description': 'See the genre of every liked song, and split mixed playlists by genre. Open source, with no server.',
      'og:image': `${site}/preview.jpg`, 'og:image:width': '1200', 'og:image:height': '630', 'twitter:card': 'summary_large_image',
    };
    return Object.entries(tags).map(([property, content]) => ({ tag: 'meta', attrs: { [property.startsWith('og:') ? 'property' : 'name']: property, content }, injectTo: 'head' }));
  },
};

/** Only in the build, because the dev server adds inline scripts of its own. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
};

/**
 * Writes genres.json with the version and size of the genre file. The version comes from its content,
 * because the ETag of GitHub Pages changes with every publish, and then everyone would download the file again.
 */
const genreVersion = (): Plugin => {
  const describe = () => {
    const path = page('public/genres.bin');
    if (!existsSync(path)) return null;
    const file = readFileSync(path);
    return JSON.stringify({ version: createHash('sha256').update(file).digest('hex').slice(0, 16), size: file.length });
  };
  return {
    name: 'genre-version',
    configureServer(server) {
      server.middlewares.use('/genres.json', (_, response) => {
        const json = describe();
        response.statusCode = json ? 200 : 404;
        response.setHeader('Content-Type', 'application/json');
        response.end(json ?? '{}');
      });
    },
    generateBundle() {
      const source = describe();
      if (source) this.emitFile({ type: 'asset', fileName: 'genres.json', source });
    },
  };
};

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), linkPreview, contentSecurityPolicy, genreVersion()],
  // Spotify accepts http only for 127.0.0.1, not for localhost.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2023', assetsInlineLimit: 0, rolldownOptions: { input: { main: page('index.html'), callback: page('callback/index.html'), privacy: page('privacy/index.html') } } },
});
