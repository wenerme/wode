import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge, type BadgeProps } from '@wener/ui/badge';
import { Button } from '@wener/ui/button';
import { Dialog } from '@wener/ui/dialog';
import { Input } from '@wener/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@wener/ui/table';
import { useId, useState } from 'react';
import { expect, waitFor, within } from 'storybook/test';

type ReleaseStatus = 'pending' | 'approved' | 'blocked';

interface Release {
	id: string;
	name: string;
	version: string;
	owner: string;
	status: ReleaseStatus;
	updated: string;
	summary: string;
	checks: string[];
}

const releases: Release[] = [
	{
		id: 'rel-101',
		name: 'Storybook catalog',
		version: '1.4.0',
		owner: 'Design systems',
		status: 'pending',
		updated: '2025-05-02',
		summary: 'Adds pattern stories and accessibility checks to the component catalog.',
		checks: ['Accessibility tests pass', 'Visual review requested'],
	},
	{
		id: 'rel-102',
		name: 'Billing service',
		version: '3.2.1',
		owner: 'Payments',
		status: 'approved',
		updated: '2025-05-01',
		summary: 'Fixes rounding for invoices with mixed currencies.',
		checks: ['Unit tests pass', 'Migration reviewed'],
	},
	{
		id: 'rel-103',
		name: 'Search indexer',
		version: '0.9.0',
		owner: 'Platform',
		status: 'blocked',
		updated: '2025-04-29',
		summary: 'Moves indexing to batched jobs. Blocked on load test results.',
		checks: ['Load test missing'],
	},
	{
		id: 'rel-104',
		name: 'Mobile web shell',
		version: '2.0.0',
		owner: 'Apps',
		status: 'pending',
		updated: '2025-04-28',
		summary: 'Updates navigation and offline caching.',
		checks: ['Smoke tests pass', 'Product sign-off pending'],
	},
];

const statusTone: Record<ReleaseStatus, NonNullable<BadgeProps['tone']>> = {
	pending: 'warning',
	approved: 'success',
	blocked: 'error',
};

const statusLabel: Record<ReleaseStatus, string> = {
	pending: 'Pending',
	approved: 'Approved',
	blocked: 'Blocked',
};

function StatusBadge({ status }: { status: ReleaseStatus }) {
	return (
		<Badge variant='soft' tone={statusTone[status]} size='sm'>
			{statusLabel[status]}
		</Badge>
	);
}

function ReleaseDetails({ release }: { release: Release }) {
	return (
		<Dialog.Root>
			<Dialog.Trigger
				render={<Button type='button' variant='outline' size='sm' />}
				aria-label={`Review ${release.name}`}
			>
				Review
			</Dialog.Trigger>
			<Dialog.Content>
				<div className='flex items-start justify-between gap-3'>
					<Dialog.Title className='text-lg font-semibold'>{release.name}</Dialog.Title>
					<StatusBadge status={release.status} />
				</div>
				<Dialog.Description className='text-base-content/80 text-sm'>{release.summary}</Dialog.Description>
				<dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
					<dt className='text-base-content/70'>Version</dt>
					<dd className='font-mono'>{release.version}</dd>
					<dt className='text-base-content/70'>Owner</dt>
					<dd>{release.owner}</dd>
					<dt className='text-base-content/70'>Updated</dt>
					<dd>{release.updated}</dd>
				</dl>
				<div>
					<h2 className='mb-1 text-sm font-medium'>Checks</h2>
					<ul className='list-disc ps-5 text-sm'>
						{release.checks.map((check) => (
							<li key={check}>{check}</li>
						))}
					</ul>
				</div>
				<div className='flex justify-end'>
					<Dialog.Close render={<Button type='button' variant='ghost' />}>Close</Dialog.Close>
				</div>
			</Dialog.Content>
		</Dialog.Root>
	);
}

function ReleaseReviewPage() {
	const filterId = useId();
	const statusId = useId();
	const [query, setQuery] = useState('');
	const [status, setStatus] = useState<ReleaseStatus | 'all'>('all');

	const q = query.trim().toLowerCase();
	const rows = releases.filter(
		(r) =>
			(status === 'all' || r.status === status) &&
			(!q || `${r.name} ${r.owner} ${r.version}`.toLowerCase().includes(q)),
	);

	return (
		<main className='bg-base-200 text-base-content min-h-screen min-w-0 p-4 sm:p-6'>
			<div className='mx-auto grid max-w-5xl min-w-0 gap-4'>
				<header>
					<h1 className='text-2xl font-semibold'>Release review</h1>
					<p className='text-base-content/70 text-sm'>Check pending releases before they ship.</p>
				</header>

				<section className='bg-base-100 border-base-300 rounded-box grid min-w-0 gap-4 border p-4'>
					<form role='search' className='flex flex-wrap items-end gap-3' onSubmit={(e) => e.preventDefault()}>
						<div className='grid min-w-48 flex-1 gap-1'>
							<label htmlFor={filterId} className='text-sm font-medium'>
								Filter releases
							</label>
							<Input
								id={filterId}
								type='search'
								placeholder='Name, owner or version'
								value={query}
								onChange={(e) => setQuery(e.target.value)}
							/>
						</div>
						<div className='grid gap-1'>
							<label htmlFor={statusId} className='text-sm font-medium'>
								Status
							</label>
							<select
								id={statusId}
								className='select'
								value={status}
								onChange={(e) => setStatus(e.target.value as ReleaseStatus | 'all')}
							>
								<option value='all'>All</option>
								<option value='pending'>Pending</option>
								<option value='approved'>Approved</option>
								<option value='blocked'>Blocked</option>
							</select>
						</div>
					</form>

					<p className='text-base-content/70 text-sm' aria-live='polite'>
						{rows.length} of {releases.length} releases
					</p>

					<Table size='sm' aria-label='Releases' containerClassName='max-w-full'>
						<TableHeader>
							<TableRow>
								<TableHead>Release</TableHead>
								<TableHead>Version</TableHead>
								<TableHead>Owner</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Updated</TableHead>
								<TableHead>
									<span className='sr-only'>Actions</span>
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.length === 0 ? (
								<TableRow>
									<TableCell colSpan={6} className='text-base-content/70 text-center'>
										No releases match these filters.
									</TableCell>
								</TableRow>
							) : (
								rows.map((r) => (
									<TableRow key={r.id}>
										<TableCell className='font-medium whitespace-nowrap'>{r.name}</TableCell>
										<TableCell className='font-mono'>{r.version}</TableCell>
										<TableCell className='whitespace-nowrap'>{r.owner}</TableCell>
										<TableCell>
											<StatusBadge status={r.status} />
										</TableCell>
										<TableCell className='whitespace-nowrap'>
											<time dateTime={r.updated}>{r.updated}</time>
										</TableCell>
										<TableCell className='text-right'>
											<ReleaseDetails release={r} />
										</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
					</Table>
				</section>
			</div>
		</main>
	);
}

const meta = {
	title: 'Patterns/Release Review',
	component: ReleaseReviewPage,
	parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ReleaseReviewPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Queue: Story = {};

export const Interactions: Story = {
	play: async ({ canvas, canvasElement, userEvent, step }) => {
		const page = within(canvasElement.ownerDocument.body);
		await expect(canvas.getByRole('heading', { level: 1, name: 'Release review' })).toBeVisible();

		await step('Filter by text', async () => {
			await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter releases' }), 'storybook');
			await expect(canvas.getByText('Storybook catalog')).toBeVisible();
			await expect(canvas.queryByText('Billing service')).not.toBeInTheDocument();
			await expect(canvas.queryByText('Search indexer')).not.toBeInTheDocument();
		});

		await step('Filter by status', async () => {
			await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Status' }), 'blocked');
			await expect(canvas.getByText('No releases match these filters.')).toBeVisible();
			await userEvent.selectOptions(canvas.getByRole('combobox', { name: 'Status' }), 'all');
			await expect(canvas.getByText('Storybook catalog')).toBeVisible();
		});

		await step('Open details and close with Escape', async () => {
			const trigger = canvas.getByRole('button', { name: 'Review Storybook catalog' });
			await userEvent.click(trigger);
			const dialog = await page.findByRole('dialog', { name: 'Storybook catalog' });
			await expect(dialog).toBeVisible();
			await expect(within(dialog).getByText('1.4.0')).toBeVisible();
			await userEvent.keyboard('{Escape}');
			await waitFor(() => expect(page.queryByRole('dialog', { name: 'Storybook catalog' })).not.toBeInTheDocument());
			await waitFor(() => expect(trigger).toHaveFocus());
		});
	},
};
