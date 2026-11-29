import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';

test('ギャラリーを静的に生成し、不正な写真を検出する', async () => {
	const root = process.cwd();
	const project = await mkdtemp(path.join(os.tmpdir(), 'ordinary-tokyo-gallery-'));
	try {
		for (const name of ['src', 'scripts', 'public', 'astro.config.mjs', 'package.json', 'tsconfig.json']) {
			await cp(path.join(root, name), path.join(project, name), { recursive: true });
		}
		await symlink(path.join(root, 'node_modules'), path.join(project, 'node_modules'), 'dir');
		const articlePath = path.join(project, 'src/content/articles/gallery-fixture.md');
		const imageDir = path.join(project, 'src/assets/articles/gallery-fixture/images');
		await mkdir(imageDir, { recursive: true });
		for (const [name, width, height] of [['gogo-curry-portrait', 120, 160], ['gogo-curry-landscape', 160, 90], ['second-landscape', 160, 90]]) {
			await sharp({ create: { width, height, channels: 3, background: '#446688' } })
				.jpeg().toFile(path.join(imageDir, `${name}.jpg`));
		}
		const original = await readFile(path.join(root, 'src/content/articles/saizeriya-ordering.md'), 'utf8');
		const fixture = original
			.replace('slug: saizeriya-ordering', 'slug: gallery-fixture')
			.replace('heroImage: "./images/hero.webp"', 'heroImage: "./images/gogo-curry-portrait.jpg"')
			.replace('draft: false', `draft: false
galleries:
  gogo-curry:
    - src: "./images/gogo-curry-portrait.jpg"
      alt: "Portrait photo"
      caption: "A & B"
    - src: "./images/gogo-curry-landscape.jpg"
      alt: "Landscape photo"
  empty: []
  second:
    - src: "./images/second-landscape.jpg"
      alt: "Other gallery photo"`)
			.concat('\n\n<!-- gallery:gogo-curry -->\n\n<!-- gallery:empty -->\n\n<!-- gallery:missing -->\n\n<!-- gallery:constructor -->\n\n<!-- gallery:second -->\n');
		await writeFile(articlePath, fixture);
		const build = () => execFileSync('npm', ['run', 'build'], {
			cwd: project, encoding: 'utf8', stdio: 'pipe',
		});
		build();
		const html = await readFile(path.join(project, 'dist/gallery-fixture/index.html'), 'utf8');
		assert.equal((html.match(/<section class="photo-gallery"/g) ?? []).length, 2);
		assert.equal((html.match(/class="photo-gallery__slide"/g) ?? []).length, 3);
		assert.match(html, /alt="Portrait photo"[^>]*loading="lazy"/);
		assert.match(html, /data-caption="A &amp; B"/);
		assert.match(html, /<figcaption>A &amp; B<\/figcaption>/);
		assert.match(html, /<figcaption><\/figcaption>/);
		assert.doesNotMatch(html, /<!-- gallery:/);
		assert.doesNotMatch(html, /<img[^>]*src=[^>]*class="photo-gallery__full"/);
		const normal = await readFile(path.join(project, 'dist/saizeriya-ordering/index.html'), 'utf8');
		assert.doesNotMatch(normal, /<section class="photo-gallery"|<!-- gallery:/);

		await writeFile(articlePath, fixture.replace('./images/gogo-curry-portrait.jpg"\n      alt:', './images/gogo-curry-missing.jpg"\n      alt:'));
		assert.throws(build, /Gallery image not found/);
		await writeFile(articlePath, fixture.replace('      alt: "Portrait photo"\n', ''));
		assert.throws(build, /alt/);
		await writeFile(articlePath, fixture.replace('./images/gogo-curry-portrait.jpg"\n      alt:', './images/other-portrait.jpg"\n      alt:'));
		assert.throws(build, /gallery image filename must start/);
	} finally {
		await rm(project, { recursive: true, force: true });
	}
});
