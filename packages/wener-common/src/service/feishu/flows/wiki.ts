import { z } from 'zod';
import { FeishuServiceErrorCodes } from '../errors';
import type { FeishuOperationName, FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { type FeishuFlowOptions, feishuAsRecord, feishuBindCaller } from './bind';
import { type FeishuFlowPreview, type FeishuPlan, type FeishuStep, feishuRunPlan, feishuStep } from './plan';
import { FeishuFlowError, FeishuFlowInputError, feishuParseFlowInput, feishuServiceCause } from './report';
import { feishuCheckWait, feishuWaitTask } from './wait';

/**
 * Wiki writes that need more than one call, each run as one caller:
 *
 * - a node write (create, copy, move, rename) whose space is not given: the space is found first, from the node (or
 *   the node holding a document), or the signed-in user's personal library (`my_library`), then the write is sent;
 * - deleting a node: always looked up first (its space and the token the deletion takes, as lark-cli `+node-delete`),
 *   deleted, and an asynchronous deletion waited for;
 * - moving a Drive document into a space, and waiting for its move task.
 *
 * A wait that runs out answers `unknown` with the task ID to check later (`getWikiTask`); a failed task answers
 * `failed`.
 */

type Wait = { attempts?: number; intervalMs?: number; maxIntervalMs?: number };
type ObjectType = z.output<typeof s.FeishuWikiObjectTypeSchema>;
const TOKEN = s.FeishuGetWikiNodeInputSchema.shape.token;
const TASK_ID = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u);
/** A space ID that only stands in for the one a lookup finds, in checks and previews: a route template never shows it. */
const PLACEHOLDER_SPACE = '0';
const LOOKUP_NODE = { method: 'GET', path: '/open-apis/wiki/v2/spaces/get_node' } as const;
const LOOKUP_LIBRARY = { method: 'GET', path: '/open-apis/wiki/v2/spaces/{space_id}' } as const;

/** How a flow that may wait ended: `done`, `failed`, `unknown` (out of attempts), or `pending` (it did not wait). */
export type FeishuWikiTaskStatus = 'done' | 'failed' | 'unknown' | 'pending';

/** The node writes whose space a plan can find first. */
export type FeishuWikiNodeWrite = 'createWikiNode' | 'copyWikiNode' | 'moveWikiNode' | 'renameWikiNode';

/**
 * Where a node write's space comes from when `spaceId` is not given: a node (with `objType`, the node that holds that
 * document), or the signed-in user's personal library. A node given by a document token is always looked up, since
 * the write takes the node token.
 */
export type FeishuWikiLocate = { node: string; objType?: ObjectType } | { library: true };

/** What the lookup found: the space, and the node token when the locator was a node. */
export interface FeishuWikiFound {
	spaceId: string;
	nodeToken?: string;
}

export interface FeishuWikiNodeRequest<N extends FeishuWikiNodeWrite> {
	tool: N;
	/** The space, when known: a locator by node token is then not looked up. */
	spaceId?: string;
	/** Where the space (and node token) are found when not known; none when `spaceId` is all the write needs. */
	locate?: FeishuWikiLocate;
	/** The write's input from the space (and node token) found. */
	input(found: FeishuWikiFound): Omit<FeishuServiceInputs[N], 'dryRun'>;
}

/** The read a node request needs first, if any. */
function lookup(spaceId: string | undefined, locate: FeishuWikiLocate | undefined) {
	if (!locate) return undefined;
	if ('library' in locate) return spaceId === undefined ? ('getWikiSpace' as const) : undefined;
	return spaceId === undefined || (locate.objType ?? 'wiki') !== 'wiki' ? ('getWikiNode' as const) : undefined;
}

/** The tools a node request uses: its lookup, if any, then its write (for a caller's gate). */
export function feishuWikiNodeTools(
	request: Pick<FeishuWikiNodeRequest<FeishuWikiNodeWrite>, 'tool' | 'spaceId' | 'locate'>,
): readonly [FeishuOperationName, ...FeishuOperationName[]] {
	const read = lookup(request.spaceId, request.locate);
	return read ? [read, request.tool] : [request.tool];
}

/**
 * The plan of one node write: the write alone when its space is known (and the node is named by its node token), else
 * a lookup bound to the caller, then the write. A given space must match the one a node lookup finds. A preview looks
 * nothing up: it shows the write and lists the lookup.
 */
export function feishuWikiNodePlan<N extends FeishuWikiNodeWrite>(
	request: FeishuWikiNodeRequest<N>,
): readonly FeishuStep[] | FeishuPlan {
	const { tool, locate } = request;
	const spaceId =
		request.spaceId === undefined ? undefined : feishuParseFlowInput(s.FeishuWikiSpaceIdSchema, request.spaceId);
	const node = locate && 'node' in locate ? feishuParseFlowInput(TOKEN, locate.node) : undefined;
	const objType =
		locate && 'node' in locate ? feishuParseFlowInput(s.FeishuWikiObjectTypeSchema, locate.objType ?? 'wiki') : 'wiki';
	const write = (found: FeishuWikiFound) =>
		feishuStep({ tool, input: () => request.input(found) as FeishuServiceInputs[N] });
	const read = lookup(spaceId, locate);
	if (!read) {
		if (spaceId === undefined) throw new FeishuFlowInputError('A wiki node write needs a space or a node to find it');
		return [write({ spaceId, ...(node === undefined ? {} : { nodeToken: node }) })];
	}
	const stand = { spaceId: spaceId ?? PLACEHOLDER_SPACE, ...(node === undefined ? {} : { nodeToken: node }) };
	return {
		async build(get) {
			if (read === 'getWikiSpace') {
				const space = feishuAsRecord((await get('getWikiSpace', { spaceId: s.FEISHU_WIKI_MY_LIBRARY })).space);
				const found = s.FeishuWikiSpaceIdSchema.safeParse(space.space_id).data;
				if (found === undefined)
					throw new FeishuFlowInputError('The personal library lookup answered no usable space ID; nothing was sent');
				return [write({ spaceId: found })];
			}
			const answer = await get('getWikiNode', objType === 'wiki' ? { token: node! } : { token: node!, objType });
			const found = feishuAsRecord(answer.node);
			const space = s.FeishuWikiSpaceIdSchema.safeParse(found.space_id).data;
			const nodeToken = TOKEN.safeParse(found.node_token).data;
			if (space === undefined || nodeToken === undefined)
				throw new FeishuFlowInputError('The wiki node lookup answered no usable space or node token; nothing was sent');
			if (spaceId !== undefined && space !== spaceId)
				throw new FeishuFlowInputError('The wiki node is not in the given space; nothing was sent');
			return [write({ spaceId: space, nodeToken })];
		},
		preview: () => ({
			steps: [write(stand)],
			info: {
				reads: [read === 'getWikiSpace' ? LOOKUP_LIBRARY : LOOKUP_NODE],
				note:
					read === 'getWikiSpace'
						? "The signed-in user's personal library (my_library) is looked up first for its space ID"
						: 'The node is looked up first for its space and node token',
			},
		}),
	};
}

const WRITE_LABELS: Record<FeishuWikiNodeWrite, string> = {
	createWikiNode: 'wiki node create',
	copyWikiNode: 'wiki node copy',
	moveWikiNode: 'wiki node move',
	renameWikiNode: 'wiki node rename',
};

/** Run one node write ({@link feishuWikiNodePlan}) as one caller; a dry run previews it. */
export async function feishuWriteWikiNode<N extends FeishuWikiNodeWrite>(
	service: IFeishuService,
	request: FeishuWikiNodeRequest<N>,
	options: FeishuFlowOptions = {},
): Promise<unknown> {
	const plan = feishuWikiNodePlan(request);
	return feishuRunPlan(service, WRITE_LABELS[request.tool], plan, feishuWikiNodeTools(request), options);
}

export interface FeishuDeleteWikiNodeInput {
	/** The node token, or (with `objType`) the token of the document the node holds. */
	token: string;
	/** `wiki` (the default) for a node token, else the type of the document the node holds. */
	objType?: ObjectType;
	/** The space the node must be in; it is checked against the lookup, never trusted alone. */
	spaceId?: string;
	/** Delete the children too (the default); false lifts them to the parent. */
	includeChildren?: boolean;
	/** Wait for an asynchronous deletion (the default, with these overrides), or `false` to return its task ID. */
	wait?: Wait | false;
}

export interface FeishuDeleteWikiNodeResult {
	space_id: string;
	/** The token deleted: the node token, or the document token for another `obj_type`. */
	token: string;
	obj_type: string;
	include_children: boolean;
	/** Set when Feishu deletes asynchronously. */
	task_id?: string;
	status: FeishuWikiTaskStatus;
	/** The last task read, when it waited. */
	task?: unknown;
	checks?: number;
	/** How to check the task later, while it is not done. */
	check?: FeishuWikiTaskCheck;
}

export const FEISHU_WIKI_DELETE_TOOLS = ['getWikiNode', 'deleteWikiNode'] as const;

/**
 * Delete a wiki node as lark-cli `wiki +node-delete` does: look the node up first (its space, and the token the delete
 * takes: the node token for `objType` `wiki`, else the document token, refused for a shortcut, whose document belongs to
 * its origin), delete it, then wait for an asynchronous deletion. A given `spaceId` must match the node's. A dry run
 * looks nothing up: it previews the deletion and lists the lookup.
 */
export async function feishuDeleteWikiNode(
	service: IFeishuService,
	input: FeishuDeleteWikiNodeInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuDeleteWikiNodeResult | FeishuFlowPreview> {
	const token = feishuParseFlowInput(TOKEN, input.token);
	const objType = feishuParseFlowInput(s.FeishuWikiObjectTypeSchema, input.objType ?? 'wiki');
	const spaceId =
		input.spaceId === undefined ? undefined : feishuParseFlowInput(s.FeishuWikiSpaceIdSchema, input.spaceId);
	const includeChildren = input.includeChildren ?? true;
	// The wait is checked before anything is deleted.
	if (input.wait !== false) feishuCheckWait(input.wait ?? {});
	const deletion = (space: string, target: string) =>
		feishuStep({
			tool: 'deleteWikiNode',
			input: (): FeishuServiceInputs['deleteWikiNode'] => ({ spaceId: space, token: target, objType, includeChildren }),
		});
	let resolved = { space: spaceId ?? PLACEHOLDER_SPACE, token };
	const plan: FeishuPlan = {
		async build(read) {
			const found = feishuAsRecord(
				(await read('getWikiNode', objType === 'wiki' ? { token } : { token, objType })).node,
			);
			const space = s.FeishuWikiSpaceIdSchema.safeParse(found.space_id).data;
			if (space === undefined)
				throw new FeishuFlowInputError('The wiki node lookup answered no usable space ID; nothing was deleted');
			if (spaceId !== undefined && space !== spaceId)
				throw new FeishuFlowInputError('The wiki node is not in the given space; nothing was deleted');
			if (objType !== 'wiki' && found.node_type === 'shortcut')
				throw new FeishuFlowInputError(
					'The node is a shortcut: delete it by its node token (obj type wiki); its document belongs to the origin',
				);
			if (objType !== 'wiki' && found.obj_type !== objType)
				throw new FeishuFlowInputError('The wiki node holds another document type; nothing was deleted');
			const target = TOKEN.safeParse(objType === 'wiki' ? found.node_token : found.obj_token).data;
			if (target === undefined)
				throw new FeishuFlowInputError('The wiki node lookup answered no usable token; nothing was deleted');
			resolved = { space, token: target };
			return [deletion(space, target)];
		},
		preview: () => ({
			steps: [deletion(spaceId ?? PLACEHOLDER_SPACE, token)],
			info: {
				reads: [LOOKUP_NODE],
				note:
					'The node is looked up first; its space and token are what is deleted' +
					(input.wait === false
						? ''
						: ', and an asynchronous deletion is waited for (GET /open-apis/wiki/v2/tasks/{task_id})'),
			},
		}),
	};
	const tools = FEISHU_WIKI_DELETE_TOOLS;
	if (options.dryRun)
		return (await feishuRunPlan(service, 'wiki node delete', plan, tools, options)) as FeishuFlowPreview;
	const principal = (await feishuBindCaller(service, options)).context.principal;
	const answer = feishuAsRecord(
		await feishuRunPlan(service, 'wiki node delete', plan, tools, { ...options, principal }),
	);
	const result = {
		space_id: resolved.space,
		token: resolved.token,
		obj_type: objType,
		include_children: includeChildren,
	};
	if (answer.task_id === undefined || answer.task_id === '') return { ...result, status: 'done' };
	// The deletion went through: a task ID that cannot be used leaves its end unknown, never "not sent".
	const taskId = TASK_ID.safeParse(answer.task_id).data;
	if (taskId === undefined)
		throw unusableTask('wiki node delete', 'deleteWikiNode', { space_id: resolved.space, token: resolved.token });
	const check = feishuWikiTaskCheck(taskId, 'delete_node');
	if (input.wait === false) return { ...result, task_id: taskId, status: 'pending', check };
	const waited = await waitTask(service, {
		label: 'wiki node delete',
		tool: 'deleteWikiNode',
		check,
		wait: input.wait,
		options: { ...options, principal },
		detail: { space_id: resolved.space, token: resolved.token },
	});
	return {
		...result,
		task_id: taskId,
		status: waited.status,
		task: waited.result,
		checks: waited.checks,
		...(waited.status === 'done' ? {} : { check }),
	};
}

/** The read that checks a wiki task later: `getWikiTask` with this input. */
export interface FeishuWikiTaskCheck {
	tool: 'getWikiTask';
	input: { taskId: string; taskType: 'move' | 'delete_node' };
}
const feishuWikiTaskCheck = (
	taskId: string,
	taskType: FeishuWikiTaskCheck['input']['taskType'],
): FeishuWikiTaskCheck => ({
	tool: 'getWikiTask',
	input: { taskId, taskType },
});

/**
 * Wait for the task of a write that went through. A status read that fails stops the wait with a
 * {@link FeishuFlowError}: the write `done`, the task's end `unknown`, and `detail` naming the task and the read that
 * checks it later (`check`).
 */
async function waitTask(
	service: IFeishuService,
	request: {
		label: string;
		tool: FeishuOperationName;
		check: FeishuWikiTaskCheck;
		wait: Wait | undefined;
		options: FeishuFlowOptions & { principal: string };
		detail: Record<string, unknown>;
	},
) {
	const { label, tool, check, wait, options } = request;
	const { taskId, taskType } = check.input;
	try {
		return await feishuWaitTask(service, { kind: 'wiki', id: taskId, taskType, ...wait }, options);
	} catch (error) {
		options.signal?.throwIfAborted();
		const cause = feishuServiceCause(error);
		throw new FeishuFlowError(
			cause?.code ?? FeishuServiceErrorCodes.OperationFailed,
			`Feishu ${label} was sent, but its task ${taskId} could not be checked${cause ? `: ${cause.message}` : ''}; check it later with getWikiTask (taskType ${taskType})`,
			{
				status: 'unknown',
				steps: [
					{ tool, outcome: 'done', produced: { task_id: taskId } },
					{ tool: 'getWikiTask', outcome: 'unknown' },
				],
				detail: { ...request.detail, task_id: taskId, task_type: taskType, check },
			},
			cause?.detail,
		);
	}
}

/** A write that went through but answered no task to follow: whether it finished is unknown. */
function unusableTask(label: string, tool: FeishuOperationName, detail: Record<string, unknown>) {
	return new FeishuFlowError(
		FeishuServiceErrorCodes.OperationFailed,
		`Feishu ${label} was sent but answered no result or task ID that can be followed; whether it finished is unknown, check before running it again`,
		{ status: 'unknown', steps: [{ tool, outcome: 'unknown' }], detail },
	);
}

export type FeishuMoveDocsToWikiInput = Omit<FeishuServiceInputs['moveDocsToWiki'], 'dryRun'> & {
	/** Wait for an asynchronous move (the default, with these overrides), or `false` to return its task ID. */
	wait?: Wait | false;
};

export type FeishuMoveDocsToWikiResult = Record<string, unknown> & {
	status: FeishuWikiTaskStatus | 'applied';
	/** The document moved, to move it back by hand (`moveWikiNodeToDrive`); a move is never rolled back. */
	source: { obj_type: string; obj_token: string };
	/** The new node, once done. */
	wiki_token?: string;
	task_id?: string;
	task?: unknown;
	checks?: number;
	/** How to check the task later, while it is not done. */
	check?: FeishuWikiTaskCheck;
};

/**
 * Move a Drive document into a wiki space as lark-cli `wiki +move` does: send the move, then wait for the `move` task
 * when Feishu answers one. It answers `done` with the new node token, `applied` when the move went to the document's
 * owner for approval, `pending` with the task ID when told not to wait, or the task's `failed`/`unknown` (with `check`).
 * Nothing is rolled back: `source` names the document, which `moveWikiNodeToDrive` moves out again (to a folder the
 * caller names; its old folder cannot be read). A dry run previews the move.
 */
export async function feishuMoveDocsToWiki(
	service: IFeishuService,
	input: FeishuMoveDocsToWikiInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuMoveDocsToWikiResult | FeishuFlowPreview> {
	const { wait, ...move } = input;
	if (wait !== false) feishuCheckWait(wait ?? {});
	const steps = [feishuStep({ tool: 'moveDocsToWiki', input: () => move })];
	const tools = ['moveDocsToWiki'] as const;
	if (options.dryRun)
		return (await feishuRunPlan(service, 'wiki move-docs', steps, tools, options)) as FeishuFlowPreview;
	const principal = (await feishuBindCaller(service, options)).context.principal;
	const answer = feishuAsRecord(
		await feishuRunPlan(service, 'wiki move-docs', steps, tools, { ...options, principal }),
	);
	// What was moved, to move it back by hand: Feishu does not roll a move back, and no API reads the Drive folder a
	// document was in (`drive.metas.batch_query` has no parent), so the folder is not reported.
	const source = { source: { obj_type: move.objType, obj_token: move.objToken } };
	if (typeof answer.wiki_token === 'string' && answer.wiki_token)
		return { ...answer, ...source, wiki_token: answer.wiki_token, status: 'done' };
	if (answer.applied === true) return { ...answer, ...source, status: 'applied' };
	const taskId = TASK_ID.safeParse(answer.task_id).data;
	if (taskId === undefined)
		throw unusableTask('wiki move-docs', 'moveDocsToWiki', { space_id: move.spaceId, ...source });
	const check = feishuWikiTaskCheck(taskId, 'move');
	if (wait === false) return { ...answer, ...source, task_id: taskId, status: 'pending', check };
	const waited = await waitTask(service, {
		label: 'wiki move-docs',
		tool: 'moveDocsToWiki',
		check,
		wait,
		options: { ...options, principal },
		detail: { space_id: move.spaceId, ...source },
	});
	const moved = feishuAsRecord(feishuAsRecord(waited.result).task).move_result;
	const node = Array.isArray(moved) ? feishuAsRecord(feishuAsRecord(moved[0]).node) : {};
	return {
		...answer,
		...source,
		task_id: taskId,
		status: waited.status,
		...(waited.status === 'done' && typeof node.node_token === 'string' ? { wiki_token: node.node_token } : {}),
		task: waited.result,
		checks: waited.checks,
		...(waited.status === 'done' ? {} : { check }),
	};
}
