import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const affiliateFile = path.join(root, 'src/data/affiliate-links.json');
const outputFile = path.join(root, 'public/staticwebapp.config.json');

const affiliateLinks = JSON.parse(await readFile(affiliateFile, 'utf8'));
const routes = Object.entries(affiliateLinks).map(([id, link]) => {
	if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
		throw new Error(`Invalid affiliate link ID "${id}". Use lowercase letters, numbers, and hyphens.`);
	}
	if (
		typeof link.label !== 'string' ||
		link.label.trim().length === 0 ||
		typeof link.url !== 'string' ||
		!URL.canParse(link.url) ||
		!['http:', 'https:'].includes(new URL(link.url).protocol)
	) {
		throw new Error(`Affiliate link "${id}" must have an absolute HTTP or HTTPS URL.`);
	}

	return {
		route: `/go/${id}/`,
		redirect: link.url,
		statusCode: 302,
	};
});

// Legacy /domain/ listing pages were consolidated into the filtered
// /guides/ index (issue #32). Keep the permanent redirects here so every
// build regenerates them alongside the affiliate /go/ routes.
// NOTE: one route per domain. Azure SWA treats "/domain/food" and
// "/domain/food/" as the same route, and duplicate routes fail the deploy.
const domainRedirects = ['food', 'infrastructure', 'shopping', 'local-places'].map(
	(domain) => ({
		route: `/domain/${domain}/`,
		redirect: `/guides/?domain=${domain}`,
		statusCode: 301,
	}),
);

const config = {
	routes: [...domainRedirects, ...routes],
	globalHeaders: {
		'X-Content-Type-Options': 'nosniff',
		'Referrer-Policy': 'strict-origin-when-cross-origin',
		'X-Frame-Options': 'DENY',
	},
};

await writeFile(outputFile, `${JSON.stringify(config, null, 2)}\n`);
