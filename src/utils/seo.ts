import { siteConfig } from "@/site.config";

const COURSE_TAG = /^etec\s*(\d{3})$/i;

/** "etec534" → "ETEC 534". Other tags are returned as they are. */
export function tagLabel(tag: string): string {
	const course = COURSE_TAG.exec(tag);
	return course ? `ETEC ${course[1]}` : tag;
}

/**
 * Tags are kept lowercase, and course codes lose their space ("ETEC 511" → "etec511"),
 * so every course has one tag and one clean URL (/tags/etec511/), the way the newer
 * posts already write them. public/_redirects sends the old /tags/etec%20511/ addresses on.
 */
export function normaliseTag(tag: string): string {
	const lower = tag.trim().toLowerCase();
	const course = COURSE_TAG.exec(lower);
	return course ? `etec${course[1]}` : lower;
}

/** The tag page's title and h1, e.g. "ETEC 534 posts". */
export function tagTitle(tag: string): string {
	return `${tagLabel(tag)} posts`;
}

/** The tag page's meta description. */
export function tagDescription(tag: string): string {
	return COURSE_TAG.test(tag)
		? `Posts from ${tagLabel(tag)}, a course in UBC's Master of Educational Technology program, by ${siteConfig.author}.`
		: `Posts about ${tag} by ${siteConfig.author}.`;
}

/** Later pages of a listing get their number, so no two pages share a title. */
export function withPageNumber(title: string, page: number): string {
	return page > 1 ? `${title}, page ${page}` : title;
}
