export type CatalogEntry = { id: string; type: 'docs' | 'story'; label: string; description: string };

export const overviewId = 'start-here-overview--welcome';

export const foundations: CatalogEntry = {
	id: 'foundations-theme--color-roles',
	type: 'story',
	label: 'Theme foundations',
	description: 'Compare surfaces, semantic colors, and interactive states in light and dark.',
};

export const catalog: CatalogEntry[] = [
	{
		id: 'primitive-overview--docs',
		type: 'docs',
		label: 'Primitives',
		description: 'Start with buttons, fields, tables, and feedback in their default, disabled, and focused states.',
	},
	{
		id: 'base-combobox--docs',
		type: 'docs',
		label: 'Base UI',
		description: 'Inspect the behavior behind comboboxes, dialogs, menus, and other headless controls.',
	},
	{
		id: 'components-window-manager--docs',
		type: 'docs',
		label: 'Windows',
		description: 'Try window chrome, docking, frame styles, and the window manager.',
	},
	{
		id: 'console-shell--docs',
		type: 'docs',
		label: 'Console',
		description: 'Explore application shells, navigation, layouts, and data views.',
	},
	{
		id: 'utilities-formats--docs',
		type: 'docs',
		label: 'Components',
		description: 'Find reusable formats, loaders, resizable layouts, and standalone utilities.',
	},
	{
		id: 'patterns-release-review--queue',
		type: 'story',
		label: 'Patterns',
		description: 'Review a release queue composed from search, status, a data table, and a details dialog.',
	},
];

export function catalogHref(entry: CatalogEntry) {
	// The canvas is served from iframe.html; navigate the manager at the directory URL.
	return `./?path=/${entry.type}/${entry.id}`;
}
