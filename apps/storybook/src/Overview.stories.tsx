import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '@wener/ui/badge';
import { ArrowRight, ArrowUpRight, Boxes, Braces, Component, LayoutTemplate, PanelsTopLeft, Rows3 } from 'lucide-react';
import { catalog, catalogHref, foundations } from './catalog';

const icons = [Component, Braces, PanelsTopLeft, LayoutTemplate, Boxes, Rows3];

function Overview() {
	return (
		<main className='mx-auto grid max-w-6xl gap-10 py-3 sm:py-8'>
			<header className='bg-neutral text-neutral-content grid overflow-hidden rounded-3xl p-6 sm:p-10 xl:grid-cols-[1fr_16rem] xl:gap-10'>
				<div className='grid justify-items-start gap-5'>
					<Badge variant='outline' className='font-mono'>
						@wener/ui
					</Badge>
					<h1 className='text-4xl leading-none font-semibold tracking-tight sm:text-6xl'>Wode Storybook</h1>
					<p className='max-w-xl text-base leading-relaxed sm:text-lg'>
						Browse the shared components behind Wener interfaces, try their states, and see how they fit together in a
						console.
					</p>
					<div className='mt-1 flex flex-wrap items-center gap-x-5 gap-y-3'>
						<a href={catalogHref(foundations)} target='_top' className='btn'>
							Theme foundations <ArrowRight aria-hidden='true' className='size-4' />
						</a>
						<a
							href='https://github.com/wenerme/wode/tree/develop/packages/ui'
							target='_blank'
							rel='noreferrer'
							className='link link-hover inline-flex items-center gap-1.5 font-medium'
						>
							View source <ArrowUpRight aria-hidden='true' className='size-4' />
						</a>
					</div>
				</div>
				<div aria-hidden='true' className='hidden content-end gap-2 xl:grid'>
					<span className='mb-2 font-mono text-xs tracking-widest uppercase'>UI layers</span>
					<div className='bg-base-100 text-base-content rounded-xl px-4 py-3 font-medium'>01 · Primitives</div>
					<div className='bg-base-200 text-base-content rounded-xl px-4 py-3 font-medium'>02 · Components</div>
					<div className='bg-base-300 text-base-content rounded-xl px-4 py-3 font-medium'>03 · Patterns</div>
				</div>
			</header>
			<nav aria-labelledby='catalog-title' className='grid gap-4'>
				<div className='grid gap-1'>
					<h2 id='catalog-title' className='text-2xl font-semibold tracking-tight'>
						Component catalog
					</h2>
					<p>Open a section below or use Storybook search to find a specific component.</p>
				</div>
				<ul className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
					{catalog.map((entry, index) => {
						const Icon = icons[index];
						return (
							<li key={entry.id}>
								<a
									href={catalogHref(entry)}
									target='_top'
									aria-label={entry.label}
									aria-describedby={`${entry.id}-description`}
									className='bg-base-100 hover:bg-base-300 focus-visible:outline-primary grid h-full content-start gap-3 rounded-2xl border p-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none'
								>
									<span className='flex items-center justify-between gap-3'>
										<Icon aria-hidden='true' className='size-5' />
										<ArrowUpRight aria-hidden='true' className='size-4' />
									</span>
									<span className='text-lg font-semibold'>{entry.label}</span>
									<span id={`${entry.id}-description`} className='text-sm leading-relaxed'>
										{entry.description}
									</span>
								</a>
							</li>
						);
					})}
				</ul>
			</nav>
		</main>
	);
}

const meta = {
	title: 'Start Here/Overview',
	component: Overview,
	parameters: { layout: 'fullscreen' },
	tags: ['!autodocs'],
} satisfies Meta<typeof Overview>;

export default meta;
export const Welcome: StoryObj<typeof meta> = {};
