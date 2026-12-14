import { Card, CardBody, CardTitle } from '@wener/ui/card';
import { ConsolePage } from '@wener/ui/console-shell';
import { ArrowRight, ArrowUpRight, BookOpen, Braces, FolderOpen } from 'lucide-react';
import { Link } from 'waku/router/client';
import { resources } from '../links';

const shortcuts = [
	{ ...resources.projects, icon: FolderOpen },
	{ ...resources.apis, icon: Braces },
	{ ...resources.storybook, icon: BookOpen },
];

export default function Home() {
	return (
		<ConsolePage
			title='Wode Console'
			description='Open a project, find an API endpoint, or explore the component library.'
		>
			<title>Wode Console</title>
			<div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
				{shortcuts.map(({ href, label, description, icon: Icon }) => (
					<Card key={href} className='bg-base-100 border-base-300 border'>
						<CardBody className='items-start gap-3'>
							<Icon className='size-5' aria-hidden />
							<CardTitle>{label}</CardTitle>
							<p className='text-base-content/75 text-sm leading-6'>{description}</p>
							{href === resources.projects.href ? (
								<Link to={href} className='link link-hover inline-flex items-center gap-2 text-sm font-medium'>
									Browse projects <ArrowRight className='size-4' aria-hidden />
								</Link>
							) : (
								<a href={href} className='link link-hover inline-flex items-center gap-2 text-sm font-medium'>
									Open {label} <ArrowUpRight className='size-4' aria-hidden />
								</a>
							)}
						</CardBody>
					</Card>
				))}
			</div>
		</ConsolePage>
	);
}

export const getConfig = () => ({ render: 'static' }) as const;
