/**
 * The share card for pages that don't make their own (home, about, projects,
 * the blog index, tags). It replaces the theme's "Astro Cactus" social-card.png.
 */
import { siteTagline } from "@/site.config";
import { pngHeaders, renderSiteCard } from "@/utils/og";

export async function GET() {
	return new Response(await renderSiteCard(siteTagline), { headers: pngHeaders });
}
