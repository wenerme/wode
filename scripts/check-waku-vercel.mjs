import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

assert.equal(process.versions.node.split('.')[0], '22', 'Use the Node runtime emitted by the pinned Waku adapter');

async function checkApp(app, title) {
	const output = new URL(`../apps/${app}/.vercel/output/`, import.meta.url);
	const file = (path) => readFile(new URL(path, output), 'utf8');
	const config = JSON.parse(await file('config.json'));
	assert.equal(config.version, 3);
	const functions = new URL('functions/', output);
	const entries = (await readdir(functions)).filter((name) => name.endsWith('.func'));
	assert.equal(entries.length, 1, `${app} should have one Vercel function`);
	const fn = new URL(`${entries[0]}/`, functions);
	const { handler, runtime } = JSON.parse(await readFile(new URL('.vc-config.json', fn), 'utf8'));
	assert.equal(runtime, 'nodejs22.x', `${app} function runtime`);
	const home = await file('static/index.html');
	assert.ok(home.includes(`>${title}</h1>`), `${app} prerendered home`);
	if (app === 'wode') {
		assert.match(home, /data-slot="console-shell-layout"/);
		assert.match(home, /href="https:\/\/wodestory\.vercel\.app\/"/);
	}
	assert.equal(config.routes.at(-1)?.dest, `/${entries[0].slice(0, -'.func'.length)}/`);

	const { default: listener } = await import(new URL(handler, fn).href);
	const server = createServer(listener).listen(0, '127.0.0.1');
	await once(server, 'listening');
	const origin = `http://127.0.0.1:${server.address().port}`;
	const get = (path) => fetch(new URL(path, origin), { signal: AbortSignal.timeout(10_000) });
	try {
		const live = await get('/api/live');
		assert.equal(live.status, 200);
		assert.match(live.headers.get('content-type') ?? '', /^application\/json/);
		assert.equal(live.headers.get('cache-control'), 'no-store');
		assert.deepEqual(await live.json(), { ok: true, app });

		for (const path of ['/api', '/api/missing']) {
			const response = await get(path);
			assert.equal(response.status, 404, `${app} ${path}`);
			assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
			assert.equal(response.headers.get('cache-control'), 'no-store');
			assert.deepEqual(await response.json(), { error: 'not_found' });
		}

		for (const path of ['/apiary', '/missing']) {
			const response = await get(path);
			assert.equal(response.status, 404, `${app} ${path}`);
			assert.match(response.headers.get('content-type') ?? '', /^text\/html/);
			assert.match(await response.text(), /<h1(?: [^>]*)?>[^<]*not found<\/h1>/i);
		}

		if (app === 'wode') {
			const page = await get('/projects');
			assert.equal(page.status, 200);
			assert.match(await page.text(), /<h1(?: [^>]*)?>Workspace projects<\/h1>/);
			// The pinned Waku adapter serves this route's Flight payload from the function, not static output.
			const payload = await get('/RSC/R/projects.txt');
			assert.equal(payload.status, 200);
			assert.match(await payload.text(), /"Workspace projects"/);
		}
	} finally {
		await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
	}
	console.log(`${app}: static home, JSON API, and Waku routing passed on ${runtime}`);
}

await checkApp('wode', 'Wode Console');
await checkApp('apis', 'Wener APIs');
