import { defineConfig } from 'vitest/config';

// Only initialize the projects that own the Git-listed CLI fixtures.
export default defineConfig({
	test: { projects: ['apps/woctl', 'packages/common', 'packages/wener-common', 'packages/wener-client'] },
});
