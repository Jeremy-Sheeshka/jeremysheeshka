import rss from "@astrojs/rss";
import { getAllPosts } from "@/data/post";
import { siteConfig } from "@/site.config";
import { collectionDateSort } from "@/utils/date";
import { tagLabel } from "@/utils/seo";

export const GET = async () => {
	const posts = (await getAllPosts()).sort(collectionDateSort);

	return rss({
		title: siteConfig.title,
		description: siteConfig.description,
		site: import.meta.env.SITE,
		customData: `<language>${siteConfig.lang.toLowerCase()}</language>`,
		items: posts.map((post) => ({
			title: post.data.title,
			description: post.data.description,
			pubDate: post.data.publishDate,
			link: `posts/${post.id}/`,
			categories: post.data.tags.map(tagLabel),
		})),
	});
};
