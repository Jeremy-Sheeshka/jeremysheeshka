/**
 * schema.org structured data shared across pages. Each node has a stable @id, so
 * the posts, the home page and the about page all describe one person and one site.
 * Only facts the site itself states go in here.
 */
import { sameAs, siteConfig } from "@/site.config";

const origin = siteConfig.url.replace(/\/$/, "");

export const ids = {
	blog: `${origin}/posts/#blog`,
	person: `${origin}/#person`,
	website: `${origin}/#website`,
};

/** The author: the same facts as the about page and the footer's profiles. */
export function personNode(image?: string) {
	return {
		"@id": ids.person,
		"@type": "Person",
		description: siteConfig.description,
		homeLocation: {
			"@type": "Place",
			name: "Prince Rupert, British Columbia, Canada",
		},
		...(image ? { image } : {}),
		jobTitle: "K-12 Teacher and Music Educator",
		name: siteConfig.author,
		sameAs,
		url: `${origin}/`,
	};
}

/** Lets other nodes point at the author without repeating every detail. */
export function personRef() {
	return { "@id": ids.person, "@type": "Person", name: siteConfig.author, url: `${origin}/` };
}

export function websiteNode() {
	return {
		"@id": ids.website,
		"@type": "WebSite",
		description: siteConfig.description,
		inLanguage: siteConfig.lang,
		name: siteConfig.title,
		publisher: { "@id": ids.person },
		url: `${origin}/`,
	};
}

/** Home › … › the page, for the breadcrumb trail under a search result. */
export function breadcrumbNode(trail: { name: string; url: string }[]) {
	return {
		"@type": "BreadcrumbList",
		itemListElement: trail.map((crumb, index) => ({
			"@type": "ListItem",
			item: crumb.url,
			name: crumb.name,
			position: index + 1,
		})),
	};
}
