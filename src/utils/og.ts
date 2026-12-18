/**
 * Share cards (Open Graph images) in the blog's own look: the cream ground,
 * the four theme colours as a stripe, and the handwritten name from the header.
 * Used by /og-image/<post>.png and by the site-wide /site-card.png.
 *
 * Satori only reads TTF, OTF and WOFF, so the fonts are TTF copies kept in
 * src/assets/fonts: Noto Sans (SIL OFL 1.1) cut down to Latin characters, and
 * the same "Jeremy Sheeshka" subset of Homemade Apple (Apache 2.0) the header uses.
 */
import { Resvg } from "@resvg/resvg-js";
import satori, { type SatoriOptions } from "satori";
import HomemadeApple from "@/assets/fonts/homemade-apple-subset.ttf";
import NotoSansBold from "@/assets/fonts/noto-sans-bold-latin.ttf";
import NotoSans from "@/assets/fonts/noto-sans-regular-latin.ttf";
import { siteConfig } from "@/site.config";

const options: SatoriOptions = {
	fonts: [
		{ data: Buffer.from(NotoSans), name: "Noto Sans", style: "normal", weight: 400 },
		{ data: Buffer.from(NotoSansBold), name: "Noto Sans", style: "normal", weight: 700 },
		{ data: Buffer.from(HomemadeApple), name: "Homemade Apple", style: "normal", weight: 400 },
	],
	height: 630,
	width: 1200,
};

/** --theme-cinnabar, --theme-royal-blue, --theme-green and --theme-bright-sun in global.css. */
const THEME = ["#e54848", "#4862e5", "#3bbe58", "#f5cf38"];
const INK = "#1f2328";
const MUTED = "#4b5158";

type Child = SatoriNode | string;
interface SatoriNode {
	type: string;
	props: { style: Record<string, unknown>; children?: Child | Child[] };
}

function h(type: string, style: Record<string, unknown>, ...children: Child[]): SatoriNode {
	const [only] = children;
	if (only === undefined) return { props: { style }, type };
	return { props: { children: children.length === 1 ? only : children, style }, type };
}

/**
 * The header's signature. The "y" and "S" swashes reach into the space between the
 * words (the header uses two spaces for the same reason), so the words are set apart.
 */
function signature(fontSize: number) {
	return h(
		"div",
		{ color: "#2e2e2e", display: "flex", fontFamily: "Homemade Apple", fontSize },
		h("span", {}, "Jeremy"),
		h("span", { marginLeft: Math.round(fontSize * 0.6) }, "Sheeshka"),
	);
}

function frame(body: SatoriNode, footerLeft: SatoriNode) {
	return h(
		"div",
		{
			backgroundColor: "#edf1e7",
			backgroundImage: "linear-gradient(180deg, #ffffff 0%, #edf1e7 62%, #e3e8dc 100%)",
			color: INK,
			display: "flex",
			flexDirection: "column",
			fontFamily: "Noto Sans",
			height: 630,
			width: 1200,
		},
		h(
			"div",
			{ display: "flex", height: 16, width: "100%" },
			...THEME.map((colour) => h("div", { backgroundColor: colour, flexGrow: 1, height: 16 })),
		),
		body,
		h(
			"div",
			{ alignItems: "flex-end", display: "flex", justifyContent: "space-between", padding: "0 72px 50px" },
			footerLeft,
			h("div", { color: MUTED, display: "flex", fontSize: 27 }, new URL(siteConfig.url).host),
		),
	);
}

function titleSize(title: string) {
	if (title.length <= 34) return 78;
	if (title.length <= 60) return 66;
	if (title.length <= 90) return 56;
	return 48;
}

async function toPng(node: SatoriNode) {
	// Satori takes React-shaped elements; these plain objects have the same shape.
	const svg = await satori(node as unknown as Parameters<typeof satori>[0], options);
	return new Uint8Array(new Resvg(svg).render().asPng());
}

/** A post's card: its course or topic, the date, the title and the signature. */
export function renderPostCard({ date, kicker, title }: { date: string; kicker?: string | undefined; title: string }) {
	const meta: Child[] = kicker
		? [h("span", { color: "#3a51c9", fontWeight: 700 }, kicker), h("span", { margin: "0 14px" }, "·"), h("span", {}, date)]
		: [h("span", {}, date)];

	return toPng(
		frame(
			h(
				"div",
				{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", padding: "40px 72px 24px" },
				h("div", { color: MUTED, display: "flex", fontSize: 28 }, ...meta),
				h(
					"div",
					{
						display: "flex",
						fontSize: titleSize(title),
						fontWeight: 700,
						letterSpacing: "-0.02em",
						lineHeight: 1.14,
						marginTop: 22,
					},
					title,
				),
			),
			signature(44),
		),
	);
}

/** The card for every page without its own: the name and one line about the site. */
export function renderSiteCard(tagline: string) {
	return toPng(
		frame(
			h(
				"div",
				{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", padding: "40px 72px 24px" },
				signature(96),
				h(
					"div",
					{ display: "flex", fontSize: 46, fontWeight: 700, letterSpacing: "-0.01em", lineHeight: 1.2, marginTop: 34 },
					tagline,
				),
			),
			h("div", { display: "flex" }),
		),
	);
}

export const pngHeaders = {
	"Cache-Control": "public, max-age=31536000, immutable",
	"Content-Type": "image/png",
};
