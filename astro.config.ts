import fs from "node:fs";
// Rehype plugins
import { rehypeHeadingIds } from "@astrojs/markdown-remark";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwind from "@tailwindcss/vite";
import { defineConfig, envField } from "astro/config";
import expressiveCode from "astro-expressive-code";
import icon from "astro-icon";
import robotsTxt from "astro-robots-txt";
import webmanifest from "astro-webmanifest";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeExternalLinks from "rehype-external-links";
import rehypeUnwrapImages from "rehype-unwrap-images";
// Remark plugins
import remarkDirective from "remark-directive";
import { remarkAdmonitions } from "./src/plugins/remark-admonitions";
import { remarkGithubCard } from "./src/plugins/remark-github-card";
import { remarkReadingTime } from "./src/plugins/remark-reading-time";
import { expressiveCodeOptions, siteConfig } from "./src/site.config";

import react from "@astrojs/react";

// Pages that shouldn't be in the sitemap: the search results page (noindex), the
// ETEC 522 pitch pages for Cadenza and Curator (their layout marks them noindex), and
// /cadenza-app/, which only forwards to the app.
const notInSitemap = [/^\/search\/$/, /^\/cadenza\//, /^\/cadenza-app\/$/, /^\/curator\//];

export default defineConfig({
    site: siteConfig.url,
    image: {
        // Allows Astro to optimize profile photos from webmentioners
        domains: ["webmention.io"],
    },
    // Fallback pages for the old course tag addresses. Netlify answers these with a 301
    // (public/_redirects); the pages cover any host that doesn't read that file.
    redirects: {
        "/tags/etec 500": "/tags/etec500/",
        "/tags/etec 510": "/tags/etec510/",
        "/tags/etec 511": "/tags/etec511/",
        "/tags/etec 512": "/tags/etec512/",
    },
    integrations: [
      expressiveCode(expressiveCodeOptions),
      icon(),
      sitemap({
          filter: (page) => !notInSitemap.some((pattern) => pattern.test(new URL(page).pathname)),
      }),
      // ✅ Ensure MDX uses the same Markdown pipeline (remark/rehype) as .md
      mdx({
          remarkPlugins: [remarkReadingTime, remarkDirective, remarkGithubCard, remarkAdmonitions],
          rehypePlugins: [
              rehypeHeadingIds,
              [rehypeAutolinkHeadings, { behavior: "wrap", properties: { className: ["not-prose"] } }],
              [rehypeExternalLinks, { rel: ["noreferrer", "noopener"], target: "_blank" }],
              rehypeUnwrapImages,
          ],
      }),
      robotsTxt(),
      webmanifest({
          name: siteConfig.title,
          short_name: "J. Sheeshka",
          description: siteConfig.description,
          lang: siteConfig.lang,
          icon: "public/icon.svg",
          icons: [
              { src: "icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
              { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
              { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          ],
          start_url: "/",
          // The cream ground from global.css (the theme's dark grey and cactus green were left here)
          background_color: "#edf1e7",
          theme_color: "#edf1e7",
          display: "standalone",
          config: {
              insertFaviconLinks: false,
              insertThemeColorMeta: false,
              insertManifestLink: false,
          },
      }),
      react()
    ],
    markdown: {
        rehypePlugins: [
            rehypeHeadingIds,
            [rehypeAutolinkHeadings, { behavior: "wrap", properties: { className: ["not-prose"] } }],
            [rehypeExternalLinks, { rel: ["noreferrer", "noopener"], target: "_blank" }],
            rehypeUnwrapImages,
        ],
        remarkPlugins: [remarkReadingTime, remarkDirective, remarkGithubCard, remarkAdmonitions],
        remarkRehype: {
            footnoteLabelProperties: { className: [""] },
        },
    },
    vite: {
        optimizeDeps: {
            exclude: ["@resvg/resvg-js"],
        },
        plugins: [tailwind(), rawFonts([".ttf", ".woff"])],
    },
    // Env Schema: This validates your .env and GitHub Secrets during build
    env: {
        schema: {
            // Secret context: only available on the server (build time)
            WEBMENTION_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),

            // Public context: available to the browser (for the <head> links)
            WEBMENTION_URL: envField.string({ context: "client", access: "public", optional: true }),

            WEBMENTION_PINGBACK: envField.string({ context: "client", access: "public", optional: true }),
        },
    },
});

function rawFonts(ext: string[]) {
    return {
        name: "vite-plugin-raw-fonts",
        // @ts-expect-error: Vite internal type mismatch
        transform(_: unknown, id: string) {
            if (ext.some((e) => id.endsWith(e))) {
                const buffer = fs.readFileSync(id);
                return {
                    code: `export default ${JSON.stringify(buffer)}`,
                    map: null,
                };
            }
        },
    };
}