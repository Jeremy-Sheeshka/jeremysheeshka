#!/usr/bin/env node
/**
 * essay-pdf.mjs: render an MDX post as an APA 7 student paper (PDF).
 *
 *   node scripts/essay-pdf.mjs <post.mdx> <out.pdf> [--title "Paper title"] [--html <out.html>]
 *
 * The post is parsed with the same MDX parser the site uses (@mdx-js/mdx with
 * remark-gfm, resolved through @astrojs/mdx), so the PDF carries the post's own
 * words. The layout follows APA 7 for student papers: a title page, the
 * abstract on its own page, Times New Roman 12 pt (Liberation Serif, which has
 * the same metrics, where Times is not installed), double spacing, 1-inch
 * margins, page numbers top right, level 1 headings centred and bold, level 2
 * headings flush left and bold, APA tables (rules, no vertical lines), and the
 * references on a new page with 0.5-inch hanging indents.
 *
 * How the post maps onto the paper:
 *   front matter title, minus a leading "ETEC 543: Assignment 2b: "  -> paper title
 *   the first <div> before "## Abstract" (name, program, course, ...)  -> title page lines
 *   "## Abstract" and its paragraph                                  -> abstract page
 *   later "##" headings -> level 1; "###" -> level 2
 *   <Disclosure title="...">                                          -> a level 1 section
 *   list items with id="ref-..." under "## References"                -> reference entries
 * Anything carrying a data-pdf-skip attribute (such as the PDF link itself),
 * imports and other components (such as RefHighlight) are left out.
 *
 * Printing uses headless Chromium: `chromium`, or the path in CHROME_PATH.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2);
const flag = (name) => {
	const i = argv.indexOf(name);
	if (i === -1) return undefined;
	const value = argv[i + 1];
	argv.splice(i, 2);
	return value;
};
const titleOverride = flag("--title");
const htmlOut = flag("--html");
const [postPath, pdfPath] = argv;
if (!postPath || !pdfPath) {
	console.error(
		'Usage: node scripts/essay-pdf.mjs <post.mdx> <out.pdf> [--title "..."] [--html out.html]',
	);
	process.exit(1);
}

// ------------------------------------- the site's own MDX parser, via pnpm
const repo = process.cwd();
const requireFrom = (pkg) =>
	createRequire(join(realpathSync(join(repo, "node_modules", pkg)), "package.json"));
const { createProcessor } = await import(
	pathToFileURL(requireFrom("@astrojs/mdx").resolve("@mdx-js/mdx")).href
);
const { default: remarkGfm } = await import(
	pathToFileURL(requireFrom("@astrojs/mdx").resolve("remark-gfm")).href
);
// Curly quotes and apostrophes, as the blog renders them (Astro's smartypants default).
const { default: remarkSmartypants } = await import(
	pathToFileURL(requireFrom("@astrojs/markdown-remark").resolve("remark-smartypants")).href
);

// ------------------------------------------------------------- read the post
const source = readFileSync(postPath, "utf8");
const fm = source.match(/^---\n([\s\S]*?)\n---\n/);
if (!fm) throw new Error("No front matter found");
const body = source.slice(fm[0].length);
const fmTitle =
	(fm[1].match(/^title:\s*"(.*)"\s*$/m) || fm[1].match(/^title:\s*(.*)$/m) || [])[1] || "";
const paperTitle =
	titleOverride || fmTitle.replace(/^[A-Z]{2,5}\s?\d{3}[A-Z]?:\s*Assignment\s+[^:]+:\s*/, "");

let hast;
const capture = () => (tree) => {
	hast = structuredClone(tree);
};
await createProcessor({ remarkPlugins: [remarkGfm, remarkSmartypants], rehypePlugins: [capture] }).process(body);

// ----------------------------------------------------------------- helpers
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => esc(s).replace(/"/g, "&quot;");
const decode = (s) =>
	s
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, "&");
const isEl = (n) => n && ["element", "mdxJsxFlowElement", "mdxJsxTextElement"].includes(n.type);
const tagOf = (n) => (n.type === "element" ? n.tagName : n.name);
const attrsOf = (n) => {
	const out = {};
	if (n.type === "element") {
		for (const [k, v] of Object.entries(n.properties || {}))
			out[k === "className" ? "class" : k] = v;
	} else {
		for (const a of n.attributes || []) {
			if (a.type === "mdxJsxAttribute")
				out[a.name] = a.value == null ? true : typeof a.value === "string" ? decode(a.value) : "";
		}
	}
	return out;
};
const textOf = (n) => (n.type === "text" ? n.value : (n.children || []).map(textOf).join(""));
const significant = (n) => !(n.type === "text" && !n.value.trim());
const firstChild = (n) => (n.children || []).find(significant);

// Attributes worth keeping in print: ids (link targets), hrefs and table spans.
const KEEP = ["id", "href", "colspan", "rowspan", "colSpan", "rowSpan", "start"];
const VOID = new Set(["br", "hr", "img"]);

function render(n) {
	if (n.type === "text") return esc(n.value);
	if (n.type === "root") return kids(n);
	if (!isEl(n)) return ""; // imports, expressions, comments
	const tag = tagOf(n);
	const a = attrsOf(n);
	if ("data-pdf-skip" in a) return "";
	if (!tag) return kids(n); // fragment
	if (/^[A-Z]/.test(tag)) {
		if (tag === "Disclosure")
			return `<section class="disclosure"><h2>${esc(a.title || "Note")}</h2>${kids(n)}</section>`;
		return ""; // other components draw nothing on paper
	}
	if (tag === "div") return kids(n); // layout wrappers from the blog
	let cls = "";
	if (tag === "p") {
		const f = firstChild(n);
		if (f && isEl(f) && tagOf(f) === "strong" && /^Table \d+$/.test(textOf(f).trim()))
			cls = "table-label";
		if (f && isEl(f) && tagOf(f) === "em" && textOf(f).trim() === "Note.") cls = "table-note";
	}
	const attrs = KEEP.filter((k) => a[k] != null && a[k] !== false)
		.map((k) => ` ${k.toLowerCase()}="${escAttr(String(a[k]))}"`)
		.join("");
	const open = `<${tag}${cls ? ` class="${cls}"` : ""}${attrs}>`;
	return VOID.has(tag) ? open : `${open}${kids(n)}</${tag}>`;
}
const kids = (n) => (n.children || []).map(render).join("");

function findAll(n, pred, out = []) {
	if (pred(n)) out.push(n);
	for (const c of n.children || []) findAll(c, pred, out);
	return out;
}

// --------------------------------------------- split the post into regions
const regions = { pre: [], abstract: [], body: [], refs: [] };
let region = "pre";
for (const n of hast.children) {
	if (n.type === "element" && n.tagName === "h2") {
		const t = textOf(n).trim();
		if (t === "Abstract") {
			region = "abstract";
			continue;
		}
		if (t === "References") {
			region = "refs";
			continue;
		}
		if (region === "abstract" || region === "pre") region = "body";
	}
	regions[region].push(n);
}

const titleBlock = regions.pre.find(
	(n) => isEl(n) && tagOf(n) === "div" && !("data-pdf-skip" in attrsOf(n)),
);
const titleLines = titleBlock
	? (titleBlock.children || [])
			.filter((c) => isEl(c) && tagOf(c) === "p")
			.map((p) => textOf(p).trim())
	: [];
const author = titleLines[0] || "";

const refItems = regions.refs.flatMap((n) =>
	findAll(n, (x) => isEl(x) && tagOf(x) === "li" && String(attrsOf(x).id || "").startsWith("ref-")),
);
if (!regions.abstract.length) console.warn("warning: no Abstract section found");
if (!refItems.length) console.warn('warning: no reference entries (li id="ref-...") found');

// ------------------------------------------------------------------- paper
const css = `
@page {
	size: letter;
	margin: 1in;
	@top-right { content: counter(page); font-family: "Times New Roman", "Liberation Serif", Tinos, serif; font-size: 12pt; }
}
html { font-family: "Times New Roman", "Liberation Serif", Tinos, serif; font-size: 12pt; line-height: 2; color: #000; background: #fff; }
body { margin: 0; }
p { margin: 0; text-indent: 0.5in; orphans: 2; widows: 2; }
h1, h2, h3 { font-size: 12pt; line-height: 2; margin: 0; font-weight: bold; break-after: avoid; break-inside: avoid; }
h1, h2 { text-align: center; }
h3 { text-align: left; }
/* A title or heading that runs past one line breaks into even lines, so no
   single word is left alone on the last line. */
h1, h2, h3, .title-page .title { text-wrap: balance; }
a { color: inherit; text-decoration: none; }
strong, b { font-weight: bold; }

/* Title page: title three double-spaced lines down, a blank line, then the byline. */
.title-page { break-after: page; text-align: center; padding-top: 72pt; }
.title-page p { text-indent: 0; }
.title-page .title { font-weight: bold; margin-bottom: 24pt; }

.abstract { break-after: page; }
.abstract p { text-indent: 0; }

/* Tables: number in bold, title in italics, rules above and below the column
   heads and under the last row, a blank double-spaced line around the table. */
p.table-label { text-indent: 0; margin-top: 24pt; break-after: avoid; }
h2 + p.table-label, h3 + p.table-label { margin-top: 0; }
table { width: 100%; border-collapse: collapse; margin-top: 4pt; font-size: 10pt; line-height: 1.3; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { text-align: left; vertical-align: top; padding: 4pt 6pt 4pt 0; }
th { font-weight: normal; border-top: 1px solid #000; border-bottom: 1px solid #000; }
tbody tr:last-child td { border-bottom: 1px solid #000; }
p.table-note { text-indent: 0; margin-top: 4pt; }
table + p:not(.table-note), p.table-note + * { margin-top: 24pt; }

ul, ol { margin: 0; padding-left: 0.75in; }
li { padding-left: 0.1in; }

.references { break-before: page; }
.references .ref { text-indent: -0.5in; padding-left: 0.5in; overflow-wrap: anywhere; }
`;

const html = `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<title>${esc(paperTitle)}</title>
<meta name="author" content="${escAttr(author)}">
<style>${css}</style>
</head>
<body>
<section class="title-page">
<p class="title">${esc(paperTitle)}</p>
${titleLines.map((l) => `<p>${esc(l)}</p>`).join("\n")}
</section>
<section class="abstract">
<h2>Abstract</h2>
${regions.abstract.map(render).join("")}
</section>
<main>
<h1>${esc(paperTitle)}</h1>
${regions.body.map(render).join("")}
</main>
<section class="references">
<h2>References</h2>
${refItems.map((li) => `<p class="ref" id="${escAttr(String(attrsOf(li).id))}">${kids(li).trim()}</p>`).join("\n")}
</section>
</body>
</html>
`;

// ------------------------------------------------------------------- print
const work = mkdtempSync(join(tmpdir(), "essay-pdf-"));
const htmlPath = join(work, "paper.html");
writeFileSync(htmlPath, html);
if (htmlOut) writeFileSync(htmlOut, html);
const chrome = process.env.CHROME_PATH || "chromium";
try {
	execFileSync(
		chrome,
		[
			"--headless",
			"--disable-gpu",
			"--no-pdf-header-footer",
			`--user-data-dir=${join(work, "profile")}`,
			`--print-to-pdf=${resolve(pdfPath)}`,
			pathToFileURL(htmlPath).href,
		],
		{ stdio: ["ignore", "ignore", "pipe"] },
	);
} finally {
	rmSync(work, { recursive: true, force: true });
}
console.log(`Wrote ${pdfPath}: "${paperTitle}", ${refItems.length} references`);
