import type { StorybookConfig } from '@storybook/react-vite';
import { mergeConfig } from 'vite';
import uiConfig from '../../../packages/ui/.storybook/main.ts';

const config: StorybookConfig = {
	...uiConfig,
	framework: { ...uiConfig.framework, options: { builder: { viteConfigPath: null } } },
	// Storybook's server docgen needs a compiler API that TypeScript 7.0 does not expose.
	features: { docgenServer: false },
	stories: ['../src/**/*.stories.@(ts|tsx)', '../../../packages/ui/src/**/*.stories.@(ts|tsx|mdx)'],
	storySorts: [['Start Here', 'Foundations', 'Primitive', 'Base', 'Window', 'Console', 'Components', 'Patterns']],
	async viteFinal(config, options) {
		return mergeConfig(await uiConfig.viteFinal(config, options), {
			resolve: { dedupe: ['react', 'react-dom'] },
		});
	},
};

export default config;
