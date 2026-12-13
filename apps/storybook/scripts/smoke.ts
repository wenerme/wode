import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { catalog, foundations, overviewId } from '../src/catalog.ts';

const host = '127.0.0.1';
const server = await preview({
	root: fileURLToPath(new URL('../', import.meta.url)),
	configFile: false,
	appType: 'mpa',
	build: { outDir: 'storybook-static' },
	preview: { host, port: 0, strictPort: true },
});

try {
	const address = server.httpServer.address();
	assert.ok(address && typeof address !== 'string');
	const origin = `http://${host}:${address.port}`;
	console.log(`Testing the static Storybook at ${origin}`);
	const browser = await chromium.launch({ channel: process.env.STORYBOOK_SMOKE_CHROMIUM_CHANNEL });
	try {
		const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, colorScheme: 'light' });
		page.setDefaultTimeout(20_000);
		const failures: string[] = [];
		page.on('pageerror', (error) => failures.push(error.message));
		page.on('response', (response) => {
			if (response.url().startsWith(`${origin}/`) && response.status() >= 400) {
				failures.push(`${response.status()}: ${response.url()}`);
			}
		});

		const goto = (path: string) => page.goto(new URL(path, origin).href, { waitUntil: 'domcontentloaded' });
		await goto('/');
		const canvas = page.frameLocator('#storybook-preview-iframe');
		await canvas.getByRole('heading', { name: 'Wode Storybook', level: 1 }).waitFor();
		assert.ok(
			await canvas.locator('main header').evaluate((header) => getComputedStyle(header).borderRadius !== '0px'),
			'App-specific Tailwind classes must be present in the static build',
		);
		await canvas.getByRole('link', { name: foundations.label }).click();
		await page.waitForURL((url) => url.searchParams.get('path') === `/story/${foundations.id}`);
		await canvas.getByRole('heading', { name: 'Theme foundations', level: 1 }).waitFor();

		await goto(`/?path=/story/${foundations.id}&globals=theme:dark`);
		await canvas.locator('html[data-theme="dark"]').waitFor({ state: 'attached' });
		await canvas.getByRole('heading', { name: 'Actions and statuses' }).waitFor();

		await goto('/?path=/story/primitive-button--default');
		await canvas.getByRole('button', { name: '保存设置' }).waitFor();

		const primitive = catalog.find((entry) => entry.label === 'Primitives');
		assert.ok(primitive);
		await goto(`/?path=/docs/${primitive.id}`);
		await canvas.getByRole('heading', { name: 'Overview', level: 1 }).waitFor();

		await goto('/');
		await canvas.getByRole('link', { name: 'Patterns', exact: true }).click();
		await canvas.getByRole('heading', { name: 'Release review', level: 1 }).waitFor();
		await canvas.getByRole('searchbox', { name: 'Filter releases' }).fill('storybook');
		await canvas.getByText('1 of 4 releases', { exact: true }).waitFor();
		await canvas.getByRole('combobox', { name: 'Status' }).selectOption('blocked');
		await canvas.getByText('No releases match these filters.').waitFor();
		await canvas.getByRole('combobox', { name: 'Status' }).selectOption('all');
		const trigger = canvas.getByRole('button', { name: 'Review Storybook catalog' });
		await trigger.click();
		const dialog = canvas.getByRole('dialog', { name: 'Storybook catalog' });
		await dialog.waitFor();
		await page.keyboard.press('Escape');
		await dialog.waitFor({ state: 'hidden' });
		await trigger.and(canvas.locator(':focus')).waitFor();

		await page.setViewportSize({ width: 375, height: 812 });
		await goto(`/iframe.html?id=${overviewId}&viewMode=story`);
		await page.getByRole('heading', { name: 'Wode Storybook', level: 1 }).waitFor();
		assert.ok(
			await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
			'Overview must fit a 375px canvas',
		);

		assert.deepEqual(failures, [], 'Storybook must load without script or local resource errors');
		console.log('Browser smoke passed: homepage, theme, legacy docs/story, release review, and small canvas.');
	} finally {
		await browser.close();
	}
} finally {
	await new Promise<void>((resolve, reject) => server.httpServer.close((error) => (error ? reject(error) : resolve())));
}
