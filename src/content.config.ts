import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";
import { normaliseTag } from "@/utils/seo";

/** Lowercase, one spelling per course ("ETEC 511" and "etec511" are the same tag), no repeats. */
function normaliseTags(array: string[]) {
	return [...new Set(array.map(normaliseTag))];
}

const titleSchema = z.string().max(160);

const baseSchema = z.object({
	title: titleSchema,
});

const post = defineCollection({
	loader: glob({ base: "./src/content/post", pattern: "**/*.{md,mdx}" }),
	schema: ({ image }) =>
		baseSchema.extend({
			/*
			 * Optional title for search results and share previews only (<title>, og:title).
			 * The post's own `title` stays on the page, on its share card and in the archive.
			 * Use it when the title is very short ("ETEC 544: IP#6") or long enough to be cut
			 * off in search results. About 40–60 characters; " • Jeremy Sheeshka" is added after it.
			 */
			seoTitle: z.string().max(70).optional(),
			description: z.string(),
			coverImage: z
				.object({
					alt: z.string(),
					src: image(),
				})
				.optional(),
			draft: z.boolean().default(false),
			ogImage: z.string().optional(),
			tags: z.array(z.string()).default([]).transform(normaliseTags),
			publishDate: z.coerce.date(),
			updatedDate: z.coerce.date().optional(),
			pinned: z.boolean().default(false),
			// People the post refers to, surfaced as schema.org `mentions` JSON-LD.
			mentions: z.array(z.string()).default([]),
			// Render the piece as the page itself instead of a post with chrome.
			immersive: z.boolean().default(false),
			// Show other people's replies and likes under the post.
			webmentions: z.boolean().default(true),
			/*
			 * A slide deck built elsewhere (Quarto + reveal.js) and staged as a
			 * self-contained HTML file in public/. The post keeps all of its
			 * ordinary metadata — it still appears in the archive, tag pages,
			 * RSS, Pagefind and the OG image — but its own route renders the
			 * deck full-viewport instead of a post page with a link to it. No
			 * cover, no interstitial: clicking the post in the archive is
			 * landing in the presentation.
			 */
			presentation: z
				.object({
					// Absolute path under public/, e.g. "/etec534-ip2/".
					href: z.string().startsWith("/"),
					// The colour around the slides, so the page behind the deck
					// matches it while the deck loads. Defaults to a dark shell.
					background: z
						.string()
						.regex(/^#[0-9a-fA-F]{6}$/)
						.default("#181511"),
				})
				.optional(),
		}),
});

const tag = defineCollection({
	loader: glob({ base: "./src/content/tag", pattern: "**/*.{md,mdx}" }),
	schema: z.object({
		title: titleSchema.optional(),
		description: z.string().optional(),
	}),
});

export const collections = { post, tag };