import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import sharp from 'sharp';
import ts from 'typescript';

test('表示切替は絞り込みや件数を変えず、リセット後も表示形式を維持する', async () => {
	const source = await readFile('src/pages/guides.astro', 'utf8');
	const script = source.match(/<script>([\s\S]*?)<\/script>/)?.[1];
	assert.ok(script);
	const element = (dataset = {}) => ({
		dataset, hidden: true, textContent: '', attributes: {},
		addEventListener(type, handler) { this[type] = handler; },
		setAttribute(name, value) { this.attributes[name] = value; },
	});
	const cards = [
		element({ domain: 'food', stage: 'first-trip' }),
		element({ domain: 'shopping', stage: 'first-trip' }),
	];
	const filters = [
		element({ filter: 'domain', value: '' }),
		element({ filter: 'domain', value: 'food' }),
		element({ filter: 'stage', value: '' }),
		element({ filter: 'stage', value: 'repeat' }),
	];
	const views = [element({ view: 'cards' }), element({ view: 'list' })];
	const results = { classList: { toggle(_name, enabled) { this.list = enabled; } } };
	const count = element();
	const empty = element();
	const reset = element();
	const view = element();
	const filterContainer = element();
	const singles = {
		'.guide-filters': filterContainer, '.guide-count': count, '.guides-empty': empty,
		'[data-reset-filters]': reset, '.guide-view': view, '.guide-results': results,
	};
	vm.runInNewContext(ts.transpile(script), {
		document: {
			querySelector: (selector) => singles[selector],
			querySelectorAll: (selector) => ({
				'.article-card': cards, '[data-filter]': filters, '[data-view]': views,
			})[selector],
		},
		window: { location: { search: '?domain=food' } },
		URLSearchParams,
	});
	assert.equal(count.textContent, '1 guide');
	views[1].click();
	assert.equal(results.classList.list, true);
	assert.equal(views[1].attributes['aria-pressed'], 'true');
	assert.equal(views[0].attributes['aria-pressed'], 'false');
	assert.deepEqual(cards.map((card) => card.hidden), [false, true]);
	filters[3].click();
	assert.equal(count.textContent, '0 guides');
	assert.equal(empty.hidden, false);
	reset.click();
	assert.equal(count.textContent, '2 guides');
	assert.equal(results.classList.list, true);
	views[0].click();
	assert.equal(results.classList.list, false);
	assert.deepEqual(cards.map((card) => card.hidden), [false, false]);
});

test('Any Trip は各ステージと一致し、ドメインとは AND 条件で絞り込む', async () => {
	const source = await readFile('src/pages/guides.astro', 'utf8');
	const script = source.match(/<script>([\s\S]*?)<\/script>/)?.[1];
	assert.ok(script);
	const element = (dataset = {}) => ({
		dataset, hidden: true, textContent: '', attributes: {},
		addEventListener(type, handler) { this[type] = handler; },
		setAttribute(name, value) { this.attributes[name] = value; },
	});
	const cards = [
		element({ domain: 'essentials', stage: 'any-trip' }),
		element({ domain: 'food', stage: 'first-trip' }),
		element({ domain: 'food', stage: 'repeat' }),
		element({ domain: 'food', stage: 'live-like-local' }),
	];
	const buttons = [
		...['', 'essentials', 'food'].map((value) => element({ filter: 'domain', value })),
		...['', 'first-trip', 'repeat', 'live-like-local'].map((value) => element({ filter: 'stage', value })),
	];
	const count = element();
	const singles = {
		'.guide-filters': element(), '.guide-count': count, '.guides-empty': element(),
		'[data-reset-filters]': element(), '.guide-view': null, '.guide-results': null,
	};
	vm.runInNewContext(ts.transpile(script), {
		document: {
			querySelector: (selector) => singles[selector],
			querySelectorAll: (selector) => ({
				'.article-card': cards, '[data-filter]': buttons, '[data-view]': [],
			})[selector],
		},
		window: { location: { search: '?domain=essentials&stage=repeat' } },
		URLSearchParams,
	});
	assert.deepEqual(cards.map((card) => card.hidden), [false, true, true, true]);
	assert.equal(count.textContent, '1 guide');
	buttons[0].click();
	for (const [stage, expected] of [
		['first-trip', [false, false, true, true]],
		['repeat', [false, true, false, true]],
		['live-like-local', [false, true, true, false]],
		['', [false, false, false, false]],
	]) {
		buttons.find((button) => button.dataset.filter === 'stage' && button.dataset.value === stage).click();
		assert.deepEqual(cards.map((card) => card.hidden), expected);
		assert.equal(count.textContent, `${expected.filter((hidden) => !hidden).length} guides`);
	}
});

test('一覧に公開記事だけを新着順で表示し、サムネイルとフォールバックを生成する', async () => {
	const root = process.cwd();
	const project = await mkdtemp(path.join(os.tmpdir(), 'ordinary-tokyo-guides-'));
	try {
		for (const name of ['src', 'scripts', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json']) {
			await cp(path.join(root, name), path.join(project, name), { recursive: true });
		}
		await symlink(path.join(root, 'node_modules'), path.join(project, 'node_modules'), 'dir');
		const configPath = path.join(project, 'astro.config.mjs');
		const config = await readFile(configPath, 'utf8');
		await writeFile(configPath, config.replace('export default defineConfig({', "export default defineConfig({\n\tcacheDir: './.astro-cache',"));
		const original = await readFile(path.join(root, 'src/content/articles/saizeriya-ordering.md'), 'utf8');
		const fixture = original
			.replace('slug: saizeriya-ordering', 'slug: thumbnail-fixture')
			.replace('heroImage: "./images/hero.webp"\n', '')
			.replace(/^galleries:\n[\s\S]*?(?=^phrasesAsked:)/m, '')
			.replace('affiliateLinks: []', 'affiliateLinks: [amazon-lyart-training-chopsticks-5-pairs, rakuten-ichiran-ramen-3box, rakuten-ichiran-ramen-assortment]')
			.replace(/publishedAt: "[^"]+"/, 'publishedAt: "2099-01-01"');
		const linksPath = path.join(project, 'src/data/affiliate-links.json');
		const links = JSON.parse(await readFile(linksPath, 'utf8'));
		links['amazon-lyart-training-chopsticks-5-pairs'].comment = 'Try <this> & practice.';
		links['rakuten-ichiran-ramen-assortment'].comment = '   ';
		await writeFile(linksPath, JSON.stringify(links, null, 2));
		await writeFile(path.join(project, 'src/content/articles/thumbnail-fixture.md'), fixture);
		await writeFile(
			path.join(project, 'src/content/articles/draft-fixture.md'),
			fixture.replace('slug: thumbnail-fixture', 'slug: draft-fixture').replace('draft: false', 'draft: true'),
		);
		const svgArticlePath = path.join(project, 'src/content/articles/konbini-first-buys.md');
		const svgArticle = await readFile(svgArticlePath, 'utf8');
		await writeFile(svgArticlePath, svgArticle.replace('./images/hero.webp', './images/hero.svg'));
		execFileSync('npm', ['run', 'build'], {
			cwd: project, encoding: 'utf8', stdio: 'pipe',
			env: { ...process.env, PUBLIC_SHOW_DRAFTS: 'true', PUBLIC_ADSENSE_CLIENT_ID: 'ca-pub-test' },
		});
		const guides = await readFile(path.join(project, 'dist/guides/index.html'), 'utf8');
		const home = await readFile(path.join(project, 'dist/index.html'), 'utf8');
		const stage = await readFile(path.join(project, 'dist/stage/first-trip/index.html'), 'utf8');
		const related = await readFile(path.join(project, 'dist/saizeriya-ordering/index.html'), 'utf8');
		const affiliateFixture = await readFile(path.join(project, 'dist/thumbnail-fixture/index.html'), 'utf8');
		const affiliateSection = affiliateFixture.match(/<section aria-labelledby="affiliate-heading"[\s\S]*?<\/section>/)?.[0];
		assert.ok(affiliateSection);
		assert.equal((affiliateSection.match(/class="affiliate-list__comment"/g) ?? []).length, 1);
		assert.match(affiliateSection, /href="\/go\/amazon-lyart-training-chopsticks-5-pairs\/" data-affiliate-id="amazon-lyart-training-chopsticks-5-pairs" rel="sponsored"[\s\S]*?<\/a>\s*<p class="affiliate-list__comment">Try &lt;this&gt; &amp; practice\.<\/p>/);
		assert.match(affiliateSection, /href="\/go\/rakuten-ichiran-ramen-3box\/"/);
		assert.match(affiliateSection, /href="\/go\/rakuten-ichiran-ramen-assortment\/"/);
		for (const html of [guides, home, stage, related]) {
			assert.doesNotMatch(html, /href="\/draft-fixture\/"/);
		}
		assert.ok(guides.indexOf('href="/thumbnail-fixture/"') < guides.indexOf('href="/saizeriya-ordering/"'));
		assert.match(guides, /href="\/thumbnail-fixture\/"><img class="article-card__image" src="\/og-default\.svg"[^>]*loading="lazy"/);
		assert.match(guides, /href="\/konbini-first-buys\/"><img src="[^"]+\.svg"[^>]*loading="lazy"[^>]*class="article-card__image"/);
		const thumbnail = guides.match(/<img src="([^"]+\.webp)"[^>]*loading="lazy"[^>]*class="article-card__image"/);
		assert.ok(thumbnail);
		const metadata = await sharp(path.join(project, 'dist', thumbnail[1])).metadata();
		assert.equal(metadata.width, 640);
		assert.equal(metadata.height, 360);
		assert.match(guides, /class="guide-filters" hidden/);
		assert.match(guides, /data-filter="domain" data-value="essentials"[^>]*>Essentials<\/button>/);
		assert.match(home, /href="\/guides\/\?domain=essentials"/);
		assert.doesNotMatch(guides, /data-filter="stage" data-value="any-trip"/);
		for (const html of [home, guides]) {
			assert.doesNotMatch(html, /href="\/(?:stage\/any-trip\/|guides\/\?stage=any-trip)"/);
		}
		for (const slug of ['chopsticks-guide', 'universal-phrases']) {
			assert.match(guides, new RegExp(`<article class="article-card" data-domain="essentials" data-stage="any-trip"><a class="article-card__link" href="/${slug}/"`));
			for (const stageId of ['first-trip', 'repeat', 'live-like-local', 'any-trip']) {
				const page = await readFile(path.join(project, `dist/stage/${stageId}/index.html`), 'utf8');
				assert.match(page, new RegExp(`href="/${slug}/"`));
			}
		}
		const anyTrip = await readFile(path.join(project, 'dist/stage/any-trip/index.html'), 'utf8');
		assert.doesNotMatch(anyTrip, /href="\/saizeriya-ordering\/"[^>]*><img/);
		assert.match(guides, /https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-test/);
		assert.deepEqual(await readFile(path.join(project, 'dist/ads.txt')), await readFile(path.join(project, 'public/ads.txt')));
		assert.match(await readFile(path.join(project, 'dist/sitemap.xml'), 'utf8'), /https:\/\/ordinarytokyo\.com\/guides\//);
	} finally {
		await rm(project, { recursive: true, force: true });
	}
});
