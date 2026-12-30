import type { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { upsertRecord } from "./db.ts";
import { logEvent } from "./logger.ts";
import type { LibraryNote } from "./types.ts";
import {
	BadRequestError,
	libraryNoteToVaultRecord,
	NotFoundError,
	sanitizeSlug,
	writeLibraryNote,
} from "./vault.ts";

export interface RssFeed {
	id: string;
	title: string;
	url: string;
	added_at: string;
}

export interface RssItem {
	feed_id: string;
	feed_title: string;
	title: string;
	link: string;
	published: string;
	summary: string;
}

function validateHttpUrl(rawUrl: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl.trim());
	} catch {
		throw new BadRequestError(`Invalid URL: ${rawUrl}`);
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new BadRequestError("Only http:// and https:// URLs are allowed");
	}
	return parsed;
}

function decodeHtmlEntities(input: string): string {
	return input
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&nbsp;/g, " ")
		.replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

function htmlToCleanMarkdown(html: string): { title: string; markdown: string } {
	const ogTitle = html.match(
		/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
	)?.[1];
	const tagTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
	const h1Title = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, "");
	const title = decodeHtmlEntities((ogTitle || h1Title || tagTitle || "Clipped Note").trim());

	const articleMatch =
		html.match(/<article[^>]*>([\s\S]*?)<\/article>/i)?.[1] ??
		html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] ??
		html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ??
		html;

	let md = articleMatch
		.replace(/<(script|style|noscript|svg|nav|footer|aside|iframe)[\s\S]*?<\/\1>/gi, "")
		.replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, "\n```\n$1\n```\n")
		.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n\n")
		.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n\n")
		.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n\n")
		.replace(/<h[4-6][^]*?>([\s\S]*?)<\/h[4-6]>/gi, "\n#### $1\n\n")
		.replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
		.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
		.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, "\n> $1\n\n")
		.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
		.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**")
		.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|section|tr)>/gi, "\n\n")
		.replace(/<[^>]+>/g, "");

	md = decodeHtmlEntities(md)
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();

	if (md.length > 25_000) {
		md = `${md.slice(0, 25_000)}\n\n...(clipped)`;
	}

	return { title, markdown: md };
}

export async function clipUrlToLibrary(
	vaultPath: string,
	db: Database,
	input: { url: string; tags?: string[] },
): Promise<LibraryNote> {
	const parsed = validateHttpUrl(input.url ?? "");

	let html = "";
	try {
		const res = await fetch(parsed.toString(), {
			headers: { "User-Agent": "TakuStudio/0.7.5 (local-first clipper)" },
			signal: AbortSignal.timeout(5_000),
		});
		if (!res.ok) {
			throw new Error(`HTTP ${res.status} fetching ${parsed.hostname}`);
		}
		html = await res.text();
	} catch (e) {
		const msg = (e as Error).message || "Failed to fetch URL";
		logEvent(vaultPath, {
			level: "error",
			source: "clipper",
			task: "clip_url",
			msg,
			meta: { url: parsed.toString() },
		});
		throw new BadRequestError(`Clip failed: ${msg}`);
	}

	const { title, markdown } = htmlToCleanMarkdown(html);
	const slug = sanitizeSlug(title).slice(0, 64) || sanitizeSlug(parsed.hostname);
	const today = new Date().toISOString().slice(0, 10);
	const tags = Array.from(
		new Set([
			"clipped",
			...(Array.isArray(input.tags) ? input.tags.map((t) => String(t).trim()).filter(Boolean) : []),
		]),
	);

	const body = `> Source: [${parsed.hostname}](${parsed.toString()})\n\n${markdown}`;
	const note: LibraryNote = {
		slug,
		title,
		tags,
		status: "active",
		updated: today,
		body,
		path: `library/${slug}.md`,
	};

	writeLibraryNote(vaultPath, note);
	upsertRecord(db, libraryNoteToVaultRecord(note));
	return note;
}

function feedsFilePath(vaultPath: string): string {
	return join(vaultPath, "library", "feeds.json");
}

export function listRssFeeds(vaultPath: string): RssFeed[] {
	const path = feedsFilePath(vaultPath);
	if (!existsSync(path)) return [];
	try {
		const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
		return Array.isArray(raw) ? (raw as RssFeed[]) : [];
	} catch {
		return [];
	}
}

function writeRssFeeds(vaultPath: string, feeds: RssFeed[]): void {
	const path = feedsFilePath(vaultPath);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(feeds, null, 2)}\n`, "utf8");
}

export function addRssFeed(vaultPath: string, input: { url: string; title?: string }): RssFeed {
	const parsed = validateHttpUrl(input.url ?? "");
	const feeds = listRssFeeds(vaultPath);
	const existing = feeds.find((f) => f.url === parsed.toString());
	if (existing) return existing;

	const title = input.title?.trim() || parsed.hostname.replace(/^www\./, "");
	const id = sanitizeSlug(title) || `feed-${Date.now().toString(36)}`;
	const uniqueId = feeds.some((f) => f.id === id) ? `${id}-${Date.now().toString(36)}` : id;
	const feed: RssFeed = {
		id: uniqueId,
		title,
		url: parsed.toString(),
		added_at: new Date().toISOString(),
	};
	feeds.push(feed);
	writeRssFeeds(vaultPath, feeds);
	return feed;
}

export function deleteRssFeed(vaultPath: string, id: string): { ok: true; deleted: string } {
	const feeds = listRssFeeds(vaultPath);
	const next = feeds.filter((f) => f.id !== id);
	if (next.length === feeds.length) {
		throw new NotFoundError(`RSS feed not found: ${id}`);
	}
	writeRssFeeds(vaultPath, next);
	return { ok: true, deleted: id };
}

function stripCdata(raw: string): string {
	return decodeHtmlEntities(
		raw
			.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1")
			.replace(/<[^>]+>/g, " ")
			.replace(/\s+/g, " ")
			.trim(),
	);
}

function parseFeedXml(xml: string, feed: RssFeed): RssItem[] {
	const items: RssItem[] = [];

	// RSS 2.0 <item>
	const rssMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
	for (const match of rssMatches) {
		const block = match[1];
		const title = stripCdata(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
		const link = stripCdata(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "");
		const published = stripCdata(
			block.match(/<(?:pubDate|dc:date)[^>]*>([\s\S]*?)<\/(?:pubDate|dc:date)>/i)?.[1] ?? "",
		);
		const summary = stripCdata(
			block.match(/<(?:description|content:encoded)[^>]*>([\s\S]*?)<\/(?:description|content:encoded)>/i)?.[1] ??
				"",
		).slice(0, 240);
		if (title) {
			items.push({ feed_id: feed.id, feed_title: feed.title, title, link, published, summary });
		}
		if (items.length >= 10) break;
	}

	if (items.length > 0) return items;

	// Atom <entry>
	const atomMatches = xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi);
	for (const match of atomMatches) {
		const block = match[1];
		const title = stripCdata(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
		const link =
			block.match(/<link[^>]+href=["']([^"']+)["']/i)?.[1] ??
			stripCdata(block.match(/<id[^>]*>([\s\S]*?)<\/id>/i)?.[1] ?? "");
		const published = stripCdata(
			block.match(/<(?:updated|published)[^>]*>([\s\S]*?)<\/(?:updated|published)>/i)?.[1] ?? "",
		);
		const summary = stripCdata(
			block.match(/<(?:summary|content)[^>]*>([\s\S]*?)<\/(?:summary|content)>/i)?.[1] ?? "",
		).slice(0, 240);
		if (title) {
			items.push({ feed_id: feed.id, feed_title: feed.title, title, link, published, summary });
		}
		if (items.length >= 10) break;
	}

	return items;
}

export async function fetchRssItems(
	vaultPath: string,
	limit = 30,
): Promise<{ items: RssItem[]; errors: Array<{ feed_id: string; error: string }> }> {
	const feeds = listRssFeeds(vaultPath);
	if (feeds.length === 0) return { items: [], errors: [] };

	const results = await Promise.all(
		feeds.map(async (feed) => {
			try {
				const res = await fetch(feed.url, {
					headers: { "User-Agent": "TakuStudio/0.7.5 (RSS reader)" },
					signal: AbortSignal.timeout(3_000),
				});
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const xml = await res.text();
				return { items: parseFeedXml(xml, feed), error: null };
			} catch (e) {
				const msg = (e as Error).message || "Feed fetch failed";
				logEvent(vaultPath, {
					level: "warn",
					source: "rss",
					task: `fetch:${feed.id}`,
					msg: `RSS feed '${feed.title}' failed: ${msg}`,
					meta: { url: feed.url },
				});
				return { items: [] as RssItem[], error: { feed_id: feed.id, error: msg } };
			}
		}),
	);

	const items: RssItem[] = [];
	const errors: Array<{ feed_id: string; error: string }> = [];
	for (const r of results) {
		items.push(...r.items);
		if (r.error) errors.push(r.error);
	}

	return { items: items.slice(0, limit), errors };
}
