import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');

function syncManagerTheme() {
	const dark = colorScheme.matches;
	addons.setConfig({
		theme: create({
			base: dark ? 'dark' : 'light',
			brandTitle: 'Wode Storybook',
			brandUrl: './',
			brandTarget: '_self',
			colorSecondary: dark ? '#c4b5fd' : '#5b21b6',
		}),
	});
}

syncManagerTheme();
colorScheme.addEventListener('change', syncManagerTheme);
