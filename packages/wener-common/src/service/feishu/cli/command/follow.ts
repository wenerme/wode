import type { ServiceCliInputContext } from '../../../cli/ServiceCliDefinition';
import type { FeishuOperationName } from '../../FeishuServiceContract';
import type { IFeishuService } from '../../IFeishuService';
import { feishuAsRecord, feishuBindCaller, feishuCallTool } from '../../flows/bind';
import { feishuProgressFailure } from '../../flows/report';
import { feishuPollTask, type FeishuTaskPoll } from '../../flows/wait';

export const feishuWaitOption = {
	name: 'wait',
	description:
		'Wait for an asynchronous task to finish, polling with backoff; a failed check stops at once and prints the ' +
		'task ID with a command to check it later',
	type: 'boolean',
} as const;

/**
 * Polling after an asynchronous write. It is not a step: it runs only with `--wait`, reads the same
 * account, and reports a pending task by its ID instead of failing silently.
 */
export interface FeishuFollow extends Omit<FeishuTaskPoll, 'input'> {
	tool: FeishuOperationName;
	/** The follow-up input from the write's output; `undefined` when the write already finished. */
	input(output: unknown): { id: string; input: unknown } | undefined;
	/** A command that checks the pending item later, named in the timeout message; selection flags are appended. */
	hint(id: string): string;
}

/** POSIX single-quoting unless the value is plainly safe, for commands meant to be copied and run. */
export const feishuShellQuote = (value: string) =>
	/^[\w.:@/%=-]+$/u.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`;
const quote = feishuShellQuote;

/**
 * The selection flags the user passed (`--context`, `--service`, an explicit `--as`), so the suggested
 * command reads the same service as the same identity. No other input is echoed.
 */
export function feishuSelectionFlags(context: Pick<ServiceCliInputContext, 'options' | 'identity'>): string {
	const flags: string[] = [];
	for (const name of ['context', 'service']) {
		const value = context.options[name];
		if (typeof value === 'string' && value) flags.push(`--${name} ${quote(value)}`);
	}
	if (context.identity) flags.push(`--as ${quote(context.identity)}`);
	return flags.map((flag) => ` ${flag}`).join('');
}

/**
 * `--wait`: run the write, then poll its follow-up (the flow layer's task poll) until it is done, failed or out of
 * attempts. Every call is bound to the account that started it; one failed check stops the wait.
 */
export async function feishuFollowUp(
	client: IFeishuService,
	request: { tool: FeishuOperationName; input: object; follow: FeishuFollow; label: string; selection: string },
	signal?: AbortSignal,
) {
	const { tool, follow, label, selection } = request;
	const call = { signal, ...(await feishuBindCaller(client, { signal })) };
	const output = feishuAsRecord(await feishuCallTool(client, tool, request.input, call));
	const pending = follow.input(output);
	if (!pending) return { ...output, ready: true };
	const later = `check it with: ${follow.hint(pending.id)}${selection}`;
	const waited = await feishuPollTask(
		client,
		{
			poll: { ...follow, input: () => pending.input as never },
			id: pending.id,
			input: pending.input,
			label,
			after: `; ${later}`,
		},
		call,
	);
	if (waited.status === 'done') return { ...output, task: waited.result, ready: true };
	if (waited.status === 'failed') throw feishuProgressFailure(`Feishu ${label} task ${pending.id} failed`);
	throw feishuProgressFailure(`Feishu ${label} task ${pending.id} did not finish in time; ${later}`);
}
