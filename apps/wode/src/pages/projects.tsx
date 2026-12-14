import { ConsolePage } from '@wener/ui/console-shell';

const projects = [
	{ name: 'woctl', path: 'apps/woctl', description: 'Service-oriented command-line tools.' },
	{ name: '@wener/client', path: 'packages/wener-client', description: 'Typed clients for upstream APIs.' },
	{ name: 'MiniQuery', path: 'packages/wener-miniquery', description: 'Parse, format, and evaluate queries.' },
];

export default function Projects() {
	return (
		<ConsolePage title='Workspace projects' description='Tools and packages maintained in the Wode repository.'>
			<title>Workspace projects · Wode</title>
			<ul className='bg-base-100 divide-base-300 border-base-300 max-w-3xl divide-y rounded-xl border'>
				{projects.map(({ name, path, description }) => (
					<li className='grid gap-1 px-4 py-3' key={path}>
						<a
							href={`https://github.com/wenerme/wode/tree/develop/${path}`}
							className='link link-hover w-fit font-medium'
						>
							{name}
						</a>
						<p className='text-base-content/75 text-sm'>{description}</p>
					</li>
				))}
			</ul>
		</ConsolePage>
	);
}

// Exercise the deployed SSR and RSC handler rather than another prerendered document.
export const getConfig = () => ({ render: 'dynamic' }) as const;
