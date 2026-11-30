import type { MetadataRoute } from "next";

const LAST_MODIFIED = "2026-11-30";

/* 2027 정적 사이트(public/site)의 화면 목록. 화면을 더하거나 빼면 여기도 함께 고친다. */
const PAGES: { path: string; priority: number }[] = [
	{ path: "/", priority: 1 },
	{ path: "/technology.html", priority: 0.9 },
	{ path: "/tech-bitrate.html", priority: 0.8 },
	{ path: "/tech-compute.html", priority: 0.8 },
	{ path: "/tech-restore.html", priority: 0.8 },
	{ path: "/research.html", priority: 0.8 },
	{ path: "/product.html", priority: 0.9 },
	{ path: "/product-device.html", priority: 0.8 },
	{ path: "/product-software.html", priority: 0.8 },
	{ path: "/applications.html", priority: 0.9 },
	{ path: "/app-construction.html", priority: 0.7 },
	{ path: "/app-overseas.html", priority: 0.7 },
	{ path: "/case-detail.html", priority: 0.7 },
	{ path: "/about.html", priority: 0.8 },
	{ path: "/news.html", priority: 0.7 },
	{ path: "/recruit.html", priority: 0.6 },
	{ path: "/contact.html", priority: 0.6 },
	{ path: "/news-202609-patent.html", priority: 0.5 },
	{ path: "/news-202609-green.html", priority: 0.5 },
	{ path: "/news-202606-award.html", priority: 0.5 },
	{ path: "/news-202605-patent.html", priority: 0.5 },
	{ path: "/news-202604-patent.html", priority: 0.5 },
	{ path: "/news-202601-kolas.html", priority: 0.5 },
	{ path: "/news-202511-award.html", priority: 0.5 },
	{ path: "/news-202507-patent.html", priority: 0.5 },
	{ path: "/news-202506-pct.html", priority: 0.5 },
	{ path: "/news-202506-mpeg.html", priority: 0.5 },
	{ path: "/news-202411-award.html", priority: 0.5 },
	{ path: "/news-202410-patent.html", priority: 0.5 },
];

export default function sitemap(): MetadataRoute.Sitemap {
	const baseUrl = "https://bigtablet.com";

	return PAGES.map(({ path, priority }) => ({
		url: `${baseUrl}${path}`,
		lastModified: LAST_MODIFIED,
		changeFrequency: "monthly",
		priority,
	}));
}
