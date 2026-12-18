import type { APIContext, InferGetStaticPropsType } from "astro";
import { getAllPosts } from "@/data/post";
import { getFormattedDate } from "@/utils/date";
import { pngHeaders, renderPostCard } from "@/utils/og";
import { tagLabel } from "@/utils/seo";

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export async function GET(context: APIContext) {
	const { kicker, pubDate, title } = context.props as Props;
	const date = getFormattedDate(pubDate, { month: "long" });
	return new Response(await renderPostCard({ date, kicker, title }), { headers: pngHeaders });
}

export async function getStaticPaths() {
	const posts = await getAllPosts();
	return posts
		.filter(({ data }) => !data.ogImage)
		.map((post) => {
			const firstTag = post.data.tags[0];
			return {
				params: { slug: post.id },
				props: {
					kicker: firstTag ? tagLabel(firstTag) : undefined,
					pubDate: post.data.updatedDate ?? post.data.publishDate,
					title: post.data.title,
				},
			};
		});
}
