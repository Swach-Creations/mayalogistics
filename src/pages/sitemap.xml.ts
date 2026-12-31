import type { APIRoute } from 'astro';
import { CANONICAL_SITE_URL } from '../lib/seo';

const pages = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/services/', changefreq: 'monthly', priority: '0.9' },
  { path: '/price/', changefreq: 'weekly', priority: '0.9' },
  { path: '/request-quote/', changefreq: 'monthly', priority: '0.9' },
  { path: '/request-pickup/', changefreq: 'monthly', priority: '0.8' },
  { path: '/track/', changefreq: 'monthly', priority: '0.8' },
  { path: '/company/', changefreq: 'monthly', priority: '0.7' },
  { path: '/faqs/', changefreq: 'monthly', priority: '0.7' },
  { path: '/shipping-rules/', changefreq: 'monthly', priority: '0.6' },
  { path: '/contact/', changefreq: 'monthly', priority: '0.8' },
];

export const GET: APIRoute = () => {
  const lastmod = new Date().toISOString().slice(0, 10);
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages
      .map(
        ({ path, changefreq, priority }) =>
          `  <url>\n` +
          `    <loc>${CANONICAL_SITE_URL}${path}</loc>\n` +
          `    <lastmod>${lastmod}</lastmod>\n` +
          `    <changefreq>${changefreq}</changefreq>\n` +
          `    <priority>${priority}</priority>\n` +
          `  </url>`,
      )
      .join('\n') +
    '\n</urlset>\n';

  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
