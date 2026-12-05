import { getVisibleArticles } from '../data/articles';
import { SITE, STAGES } from '../data/site';

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function formatDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function latestUpdate(dates: Date[]): string | undefined {
	if (dates.length === 0) return undefined;
	return formatDate(new Date(Math.max(...dates.map((date) => date.getTime()))));
}

export async function GET() {
	const articles = await getVisibleArticles();

	const entries = new Map<string, string | undefined>();
	const add = (path: string, lastmod?: string) => {
		if (!entries.has(path)) entries.set(path, lastmod);
	};

	// Fixed pages carry no truthful update date, so they ship without lastmod
	// rather than a date that changes on every build.
	for (const path of ['/', '/about/', '/privacy-policy/', '/affiliate-disclosure/', '/contact/']) {
		add(path);
	}

	// The guides index reflects the most recently updated guide.
	add('/guides/', latestUpdate(articles.map((article) => article.data.updatedAt)));

	// Stage pages reflect the newest guide shown on them. Guides marked
	// any-trip appear on every stage, so they count toward each stage.
	for (const stage of Object.keys(STAGES)) {
		const shown = articles.filter(
			(article) => article.data.stage === stage || article.data.stage === 'any-trip',
		);
		add(`/stage/${stage}/`, latestUpdate(shown.map((article) => article.data.updatedAt)));
	}

	for (const article of articles) {
		add(`/${article.data.slug}/`, formatDate(article.data.updatedAt));
	}

	const urls = [...entries]
		.map(
			([path, lastmod]) =>
				`<url><loc>${escapeXml(new URL(path, SITE.url).toString())}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`,
		)
		.join('');
	const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;

	return new Response(body, {
		headers: { 'Content-Type': 'application/xml; charset=utf-8' },
	});
}
