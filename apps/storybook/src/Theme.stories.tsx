import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '@wener/ui/badge';
import { Button } from '@wener/ui/button';

const surfaces = [
	['Canvas', 'bg-base-200', '--color-base-200'],
	['Surface', 'bg-base-100', '--color-base-100'],
	['Subtle surface', 'bg-base-300', '--color-base-300'],
];

const statuses = ['info', 'success', 'warning', 'error'] as const;

function ThemeRoles() {
	return (
		<main className='mx-auto grid max-w-5xl gap-8 py-3 sm:py-8'>
			<header className='grid gap-2'>
				<p className='font-mono text-sm'>Foundations</p>
				<h1 className='text-3xl font-semibold tracking-tight sm:text-4xl'>Theme foundations</h1>
				<p className='max-w-prose'>
					Use the canvas theme menu to switch between System, Light, and Dark. This page uses the same semantic colors
					as the components in the catalog.
				</p>
			</header>
			<section aria-labelledby='surfaces' className='grid gap-3'>
				<h2 id='surfaces' className='text-xl font-semibold'>
					Surfaces
				</h2>
				<ul className='grid gap-3 sm:grid-cols-3'>
					{surfaces.map(([label, swatch, token]) => (
						<li key={token} className='bg-base-100 grid gap-2 rounded-xl border p-4'>
							<div aria-hidden='true' className={`${swatch} h-16 rounded-md border`} />
							<span className='font-medium'>{label}</span>
							<code className='text-sm'>{token}</code>
						</li>
					))}
				</ul>
			</section>
			<section aria-labelledby='actions' className='bg-base-100 grid gap-3 rounded-xl border p-5'>
				<h2 id='actions' className='text-xl font-semibold'>
					Actions and statuses
				</h2>
				<p>Tab through the buttons to see the focus indicator. Each status has a text label as well as a color.</p>
				<div className='flex flex-wrap items-center gap-2'>
					<Button type='button'>Primary</Button>
					<Button type='button' variant='outline'>
						Secondary
					</Button>
					<Button type='button' disabled>
						Disabled
					</Button>
				</div>
				<div className='flex flex-wrap gap-2'>
					{statuses.map((status) => (
						<Badge key={status} tone={status} variant='soft' className='capitalize'>
							{status}
						</Badge>
					))}
				</div>
			</section>
		</main>
	);
}

const meta = {
	title: 'Foundations/Theme',
	component: ThemeRoles,
	parameters: { layout: 'fullscreen' },
	tags: ['!autodocs'],
} satisfies Meta<typeof ThemeRoles>;

export default meta;
export const ColorRoles: StoryObj<typeof meta> = {};
