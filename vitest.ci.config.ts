import { defineConfig } from 'vite';

// Keep the existing offline CI baseline explicit. The general workspace
// config also discovers service-dependent and browser tests.
export default defineConfig({
	test: {
		include: [
			'scripts/bun-tool.test.ts',
			'scripts/run-ci-tests.test.ts',
			'packages/wener-ai/src/mcp/credentialRedirect.test.ts',
			'packages/wener-ai/src/mcp/tencent-cls/tools/search.test.ts',
			'packages/wener-utils/src/langs/getObjectId.test.ts',
			'packages/wener-server/src/entity/defineEntity.test.ts',
			'packages/wener-server/src/entity/defineEntitySchemaClass.test.ts',
			'packages/wener-common/src/fs/server/dbfs.test.ts',
		],
	},
});
