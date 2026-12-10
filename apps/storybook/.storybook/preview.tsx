import type { Preview } from '@storybook/react-vite';
import uiPreview from '../../../packages/ui/.storybook/preview';

const preview: Preview = {
	...uiPreview,
	// Storybook statically indexes preview tags; it cannot infer them from the spread.
	tags: ['autodocs'],
	initialGlobals: { ...uiPreview.initialGlobals, theme: 'system' },
	globalTypes: {
		...uiPreview.globalTypes,
		theme: {
			description: 'Canvas color scheme',
			toolbar: {
				icon: 'paintbrush',
				items: [
					{ value: 'system', title: 'System' },
					{ value: 'light', title: 'Light' },
					{ value: 'dark', title: 'Dark' },
				],
			},
		},
	},
	parameters: { ...uiPreview.parameters, options: {} },
};

export default preview;
