import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { catalog, foundations, overviewId } from '../src/catalog.ts';

const output = new URL('../storybook-static/', import.meta.url);

for (const file of ['index.html', 'iframe.html']) {
	assert.match(await readFile(new URL(file, output), 'utf8'), /<html[\s>]/i, `Invalid Storybook ${file}`);
}

const { entries } = JSON.parse(await readFile(new URL('index.json', output), 'utf8')) as {
	entries: Record<string, { type: string }>;
};

for (const { id, type } of [{ id: overviewId, type: 'story' }, foundations, ...catalog]) {
	assert.equal(entries[id]?.type, type, `Missing ${type} ${id} from Storybook index`);
}

console.log(`Validated the static Storybook and ${2 + catalog.length} catalog destinations.`);
