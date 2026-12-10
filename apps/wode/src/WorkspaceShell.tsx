'use client';

import {
	ConsoleMainHeader,
	ConsoleMainLayout,
	ConsoleModuleNavigationDrawer,
	type ConsoleModuleNavigationEntry,
	type ConsoleNavigationLinkProps,
	ConsoleNavigationModule,
	ConsoleShellLayout,
} from '@wener/ui/console-shell';
import { Blocks, BookOpen, Braces, FolderOpen, LayoutDashboard } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useRouter } from 'waku/router/client';
import { resources } from './links';

const brand = { label: 'Wode', detail: 'Console', icon: <Blocks className='size-4' aria-hidden /> };

function resourceItem({ href, label }: { href: string; label: string }, icon: ReactNode) {
	return { href, label, icon };
}

const entries: readonly ConsoleModuleNavigationEntry[] = [
	{ title: 'Workspace' },
	{ href: '/', label: 'Overview', icon: <LayoutDashboard className='size-4' aria-hidden /> },
	resourceItem(resources.projects, <FolderOpen className='size-4' aria-hidden />),
	{ title: 'Resources' },
	resourceItem(resources.apis, <Braces className='size-4' aria-hidden />),
	resourceItem(resources.storybook, <BookOpen className='size-4' aria-hidden />),
];

function WorkspaceLink({ href, children, ...props }: ConsoleNavigationLinkProps) {
	return href === '/' || href === resources.projects.href ? (
		<Link to={href} {...props}>
			{children}
		</Link>
	) : (
		<a href={href} {...props}>
			{children}
		</a>
	);
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
	const { path } = useRouter();
	const items = entries.map((entry) => ('href' in entry ? { ...entry, active: entry.href === path } : entry));
	const current = items.find((entry) => 'href' in entry && entry.active);
	return (
		<ConsoleShellLayout className='h-dvh'>
			<ConsoleNavigationModule
				brand={brand}
				items={items}
				linkComponent={WorkspaceLink}
				navigationLabel='Workspace navigation'
				storageKey='wode.console.sidebar.collapsed'
			/>
			<ConsoleModuleNavigationDrawer
				brand={brand}
				items={items}
				linkComponent={WorkspaceLink}
				navigationLabel='Workspace navigation'
			/>
			<ConsoleMainLayout
				header={
					<ConsoleMainHeader
						breadcrumbs='Wode Console'
						title={current && 'label' in current ? current.label : 'Not found'}
					/>
				}
			>
				{children}
			</ConsoleMainLayout>
		</ConsoleShellLayout>
	);
}
