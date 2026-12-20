/*
 * The site's `robots.txt`: every page may be crawled, and the sitemap that
 * lists them is given (`@astrojs/sitemap`, in `astro.config.mjs`). Search
 * engines read it at the domain's root only, where the released
 * documentation is served; the copy under `/next/` is ignored, as its pages
 * say `noindex` themselves.
 */
import type { APIRoute } from "astro";

export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL(
    `${import.meta.env.BASE_URL.replace(/\/?$/, "/")}sitemap-index.xml`,
    site,
  );
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap.href}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
