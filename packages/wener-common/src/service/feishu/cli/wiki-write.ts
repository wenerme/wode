import { serviceCliString, type ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuServiceContract, type FeishuServiceInputs } from '../FeishuServiceContract';
import { FeishuCliCommand } from '../IFeishuService';
import * as s from '../schema';
import { feishuAsRecord } from '../flows/bind';
import { FeishuFlowError, feishuProgressFailure } from '../flows/report';
import { FEISHU_TASK_POLLS } from '../flows/wait';
import {
	FEISHU_WIKI_DELETE_TOOLS,
	feishuDeleteWikiNode,
	type FeishuDeleteWikiNodeResult,
	feishuMoveDocsToWiki,
	type FeishuMoveDocsToWikiResult,
	type FeishuWikiFound,
	type FeishuWikiLocate,
	feishuWikiNodePlan,
	feishuWikiNodeTools,
} from '../flows/wiki';
import { type FeishuFollow, feishuCommand, feishuWaitOption } from './command';
import { feishuSelectionFlags, feishuShellQuote } from './command/follow';
import {
	feishuArg,
	feishuBoolean,
	feishuEnum,
	feishuFlag,
	feishuOptions,
	feishuPageInput,
	feishuParseInput,
	feishuRequired,
} from './input';
import { feishuCliTable } from './output';
import { feishuRefToken } from './ref';
import { feishuWikiNodeRef, feishuWikiSpaceRef } from './wiki';

/**
 * Wiki writes, after lark-cli `shortcuts/wiki`: spaces (`wiki space get|create|delete`), members (`wiki member
 * list|add|remove`), nodes (`wiki node create|copy|move|rename|delete|move-to-drive`, next to the `wiki node <token>` read) and Drive documents
 * moved in (`wiki move-docs`).
 *
 * A node is named by its token or `/wiki/<token>` link, or (where noted) by a document link or token with `--obj-type`,
 * which finds the node that holds it. A node write whose `--space` is left out looks the node up first, as the same
 * caller, for its space; `wiki node delete` always looks it up before deleting it, as lark-cli `+node-delete` does. `--wait`
 * follows an asynchronous deletion or move; without it the task ID is returned. A space is its numeric ID or a space
 * link; `wiki node create --space my_library` names the signed-in user's personal library (user identity only).
 */

const OBJECT_TYPES = s.FeishuWikiObjectTypeSchema.options;
const NODE_TYPES = s.FeishuWikiNodeObjTypeSchema.options;
const DOC_TYPES = s.FeishuWikiDocTypeSchema.options;
const MEMBER_TYPES = s.FeishuWikiMemberTypeSchema.options;
const ROLES = s.FeishuWikiMemberRoleSchema.options;
const SAFE_ID = /^[A-Za-z0-9_-]{1,256}$/u;

/** A node given as an argument, with the document type that finds it (a document link's, or `--obj-type`). */
function nodeArg(context: ServiceCliInputContext, label: string) {
	const explicit = feishuEnum(context.options, 'obj-type', OBJECT_TYPES);
	const { token, kind } = feishuWikiNodeRef(context, feishuArg(context.args, 0, label), label, true);
	if (kind && explicit && kind !== explicit)
		throw new ServiceCliInputError(`--obj-type ${explicit} does not match the ${kind} link`);
	return { token, objType: kind ?? explicit ?? 'wiki' };
}
const nodeTypeOption = {
	name: 'obj-type',
	description: `Type of a bare document token naming the node that holds it: ${OBJECT_TYPES.join(', ')} (default wiki, a node token); a link names its own`,
};
const spaceOption = (what: string) => ({
	name: 'space',
	description: `${what}; looked up from the node when omitted (a given one must match)`,
});

/** An optional space option: a numeric ID or space link. */
const spaceValue = (context: ServiceCliInputContext, name: string, library = false) => {
	const value = serviceCliString(context.options, name);
	return value === undefined ? undefined : feishuWikiSpaceRef(context, value, `--${name}`, library);
};
/** An optional node option: a node token or wiki link (a target is never looked up). */
const nodeValue = (context: ServiceCliInputContext, name: string) => {
	const value = serviceCliString(context.options, name);
	return value === undefined ? undefined : feishuWikiNodeRef(context, value, `--${name}`, false).token;
};

/** Where a write targets: `--to-space` (a space root), `--to-parent` (under a node), checked by the contract. */
const targetOptions = [
	{ name: 'to-space', description: 'Target space ID or link (its root, or with --to-parent another space)' },
	{ name: 'to-parent', description: 'Target parent node token or wiki link' },
];
const target = (context: ServiceCliInputContext) => {
	const targetSpaceId = spaceValue(context, 'to-space');
	const targetParentToken = nodeValue(context, 'to-parent');
	return {
		...(targetSpaceId === undefined ? {} : { targetSpaceId }),
		...(targetParentToken === undefined ? {} : { targetParentToken }),
	};
};

/** The node given as the argument, and where its space comes from: `--space`, or a lookup of the node. */
function nodeTarget(context: ServiceCliInputContext) {
	const { token, objType } = nodeArg(context, 'Node');
	const spaceId = spaceValue(context, 'space');
	return {
		token,
		...(spaceId === undefined ? {} : { spaceId }),
		locate: { node: token, objType } satisfies FeishuWikiLocate,
	};
}
/** The space and node token a node write sends, from what the lookup found (or the argument, when not looked up). */
const nodeFound = (token: string) => (found: FeishuWikiFound) => ({
	spaceId: found.spaceId,
	nodeToken: found.nodeToken ?? token,
});

/** The space and parent of `wiki node create`: at least one, a document parent looked up, `my_library` resolved. */
function createWrite(context: ServiceCliInputContext) {
	const space = spaceValue(context, 'space', true);
	const parentValue = serviceCliString(context.options, 'parent');
	const parent = parentValue === undefined ? undefined : feishuWikiNodeRef(context, parentValue, '--parent', true);
	if (space === undefined && parent === undefined)
		throw new ServiceCliInputError('Provide --space (an ID, link or my_library) or --parent');
	const library = space === s.FEISHU_WIKI_MY_LIBRARY;
	if (library && context.identity === 'tenant')
		throw new ServiceCliInputError('--space my_library is the personal library of the signed-in user; pass --as user');
	if (library && parent?.kind && parent.kind !== 'wiki')
		throw new ServiceCliInputError('With --space my_library, --parent must be a node token or wiki link');
	const shortcut = nodeValue(context, 'shortcut-to');
	const objType = feishuEnum(context.options, 'obj-type', NODE_TYPES);
	const title = serviceCliString(context.options, 'title');
	const locate: FeishuWikiLocate | undefined = library
		? { library: true }
		: parent
			? { node: parent.token, objType: parent.kind ?? 'wiki' }
			: undefined;
	return {
		tool: 'createWikiNode' as const,
		...(space === undefined || library ? {} : { spaceId: space }),
		locate,
		input: (found: FeishuWikiFound): Omit<FeishuServiceInputs['createWikiNode'], 'dryRun'> => ({
			spaceId: found.spaceId,
			...(parent ? { parentNodeToken: library ? parent.token : (found.nodeToken ?? parent.token) } : {}),
			...(objType ? { objType } : {}),
			...(shortcut ? { nodeType: 'shortcut' as const, originNodeToken: shortcut } : {}),
			...(title === undefined ? {} : { title }),
		}),
	};
}

/** A wiki task follow-up: the task ID a write answers, polled by its task type. */
function wikiTaskFollow(
	taskType: (typeof s.FeishuWikiTaskTypeSchema.options)[number],
	pending: (output: Record<string, unknown>) => boolean = () => true,
): FeishuFollow {
	return {
		...FEISHU_TASK_POLLS.wiki,
		input(output) {
			const record = feishuAsRecord(output);
			const taskId = record.task_id;
			return typeof taskId === 'string' && taskId && pending(record)
				? { id: taskId, input: { taskId, taskType } }
				: undefined;
		},
		hint: (id) => `${FeishuCliCommand} drive task ${feishuShellQuote(id)} --kind wiki --task-type ${taskType}`,
	};
}

/** `member list|add|remove`: the space argument and one member. */
const memberOptions = [
	{ name: 'member-type', description: `How --member-id is read: ${MEMBER_TYPES.join(', ')}` },
	{ name: 'member-id', description: 'One member ID or email (an app by its cli_ app ID with appid)' },
	{ name: 'role', description: `${ROLES.join(' or ')}; removing must name the role of the grant` },
];
function member(context: ServiceCliInputContext) {
	const memberType = feishuEnum(context.options, 'member-type', MEMBER_TYPES);
	if (!memberType) throw new ServiceCliInputError(`--member-type is required: ${MEMBER_TYPES.join(', ')}`);
	const memberRole = feishuEnum(context.options, 'role', ROLES);
	if (!memberRole) throw new ServiceCliInputError(`--role is required: ${ROLES.join(', ')}`);
	if (memberType === 'opendepartmentid' && context.identity === 'tenant')
		throw new ServiceCliInputError('A department can be added to a wiki space only with --as user');
	return {
		spaceId: feishuWikiSpaceRef(context, feishuArg(context.args, 0, 'Space ID'), 'Space ID'),
		memberType,
		memberId: feishuRequired(context.options, 'member-id').trim(),
		memberRole,
	};
}

/** The command that checks a wiki task later, with the user's selection flags; none for an ID of another shape. */
const wikiTaskCommand = (id: string, taskType: string, selection: string) =>
	SAFE_ID.test(id) ? `${FeishuCliCommand} drive task ${id} --kind wiki --task-type ${taskType}${selection}` : undefined;

/**
 * Run a wiki flow that may wait; a task whose status could not be read is reported with the command that checks it
 * later (`detail.next`), next to the task the flow names.
 */
async function wikiTaskRun<T>(_label: string, selection: string, run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		const detail = error instanceof FeishuFlowError ? error.report.detail : undefined;
		const check = feishuAsRecord(feishuAsRecord(detail?.check).input);
		const next =
			typeof check.taskId === 'string' && typeof check.taskType === 'string'
				? wikiTaskCommand(check.taskId, check.taskType, selection)
				: undefined;
		if (!(error instanceof FeishuFlowError) || !next) throw error;
		throw new FeishuFlowError(
			error.code,
			`${error.message.replace(/; check it later with getWikiTask \(taskType [a-z_]+\)$/u, '')}; check it with: ${next}`,
			{ ...error.report, detail: { ...detail, next } },
			error.detail,
		);
	}
}

/**
 * A wiki task that failed or did not finish in time after its write went through: an error naming the task and the
 * command that checks it (`detail.task_id`, `detail.next`), never a silent success.
 */
function wikiTaskEnded(
	label: string,
	tool: 'deleteWikiNode' | 'moveDocsToWiki',
	result: { status: string; task_id?: string; check?: { input: { taskType: string } } },
	selection: string,
	facts: Record<string, unknown>,
) {
	const id = result.task_id ?? '';
	const taskType = result.check?.input.taskType ?? (tool === 'deleteWikiNode' ? 'delete_node' : 'move');
	const next = wikiTaskCommand(id, taskType, selection);
	const failed = result.status === 'failed';
	return feishuProgressFailure(
		`Feishu ${label} task ${failed ? 'failed' : 'did not finish in time'}${next ? `; check it with: ${next}` : ''}`,
		undefined,
		'',
		{
			status: failed ? 'partial' : 'unknown',
			steps: [
				{ tool, outcome: 'done', ...(id ? { produced: { task_id: id } } : {}) },
				{ tool: 'getWikiTask', outcome: failed ? 'rejected' : 'unknown' },
			],
			detail: { ...facts, task_id: id, task_type: taskType, ...(next ? { next } : {}) },
		},
	);
}

const spaceCommands = [
	feishuCommand('getWikiSpace', {
		group: 'wiki space',
		name: 'get',
		argument: 'space',
		description:
			"Show a wiki space by ID or link; my_library shows the signed-in user's personal library with its numeric ID",
		examples: [
			{ command: 'woctl feishu --as user wiki space get my_library --json' },
			{ command: 'woctl feishu wiki space get 7034502641455497244' },
		],
		table: feishuCliTable('wikiSpace'),
		input: (context) => ({
			spaceId: feishuWikiSpaceRef(context, feishuArg(context.args, 0, 'Space ID'), 'Space ID', true),
		}),
	}),
	feishuCommand('createWikiSpace', {
		group: 'wiki space',
		name: 'create',
		description: 'Create a wiki space as the signed-in user (user identity only)',
		examples: [{ command: 'woctl feishu --as user wiki space create --name "Team notes" --yes --confirm-high-risk' }],
		options: [
			{ name: 'name', description: 'Required space name' },
			{ name: 'description', description: 'Space description' },
		],
		table: feishuCliTable('wikiSpace'),
		input({ options }) {
			const description = serviceCliString(options, 'description');
			return { name: feishuRequired(options, 'name'), ...(description === undefined ? {} : { description }) };
		},
	}),
	feishuCommand('deleteWikiSpace', {
		group: 'wiki space',
		name: 'delete',
		argument: 'space',
		description: 'Delete a wiki space and everything in it; the deletion may run asynchronously',
		examples: [{ command: 'woctl feishu wiki space delete 7034502641455497244 --yes --confirm-high-risk --wait' }],
		follow: wikiTaskFollow('delete_space'),
		input: (context) => ({
			spaceId: feishuWikiSpaceRef(context, feishuArg(context.args, 0, 'Space ID'), 'Space ID'),
		}),
	}),
];

const memberCommands = [
	feishuCommand('listWikiMembers', {
		pagination: { itemsKey: 'members' },
		group: 'wiki member',
		name: 'list',
		argument: 'space',
		description: 'List the members and admins of a wiki space (its ID or link)',
		examples: [{ command: 'woctl feishu wiki member list 7034502641455497244 --page-all --json' }],
		options: feishuOptions.page(50),
		table: feishuCliTable('wikiMembers', 'members'),
		input: (context) => ({
			spaceId: feishuWikiSpaceRef(context, feishuArg(context.args, 0, 'Space ID'), 'Space ID'),
			...feishuPageInput(context.options, 50),
		}),
	}),
	feishuCommand('addWikiMember', {
		group: 'wiki member',
		name: 'add',
		argument: 'space',
		description:
			'Add one member or admin to a wiki space; a department needs the user identity, an app is added by appid',
		examples: [
			{
				command:
					'woctl feishu wiki member add 7034502641455497244 --member-type openid --member-id ou_xxx --role member ' +
					'--yes --confirm-high-risk',
			},
		],
		options: [
			...memberOptions,
			{
				name: 'notify',
				type: 'boolean',
				negatable: true,
				description: "Notify the new member (--no-notify not to); Feishu's default when omitted",
			},
		],
		input(context) {
			const notify = feishuBoolean(context.options, 'notify');
			return { ...member(context), ...(notify === undefined ? {} : { needNotification: notify }) };
		},
	}),
	feishuCommand('removeWikiMember', {
		group: 'wiki member',
		name: 'remove',
		argument: 'space',
		description: 'Remove one member or admin from a wiki space; the type and role must match the grant',
		examples: [
			{
				command:
					'woctl feishu wiki member remove 7034502641455497244 --member-type openid --member-id ou_xxx --role member ' +
					'--yes --confirm-high-risk',
			},
		],
		options: memberOptions,
		input: member,
	}),
];

const nodeCommands = [
	feishuCommand(['getWikiSpace', 'getWikiNode', 'createWikiNode'], {
		group: 'wiki node',
		name: 'create',
		description:
			'Create a wiki node (a new docx by default, or a shortcut to a node) at a space root or under --parent; the ' +
			'space comes from --space, from the parent, or with --space my_library from the personal library',
		examples: [
			{ command: 'woctl feishu wiki node create --space 7034502641455497244 --title "Plan" --yes' },
			{
				command: 'woctl feishu wiki node create --parent https://acme.feishu.cn/wiki/wikcnXXXX --obj-type sheet --yes',
			},
			{ command: 'woctl feishu --as user wiki node create --space my_library --title "Draft" --yes' },
		],
		options: [
			{ name: 'space', description: 'Space ID, link or my_library; looked up from --parent when omitted' },
			{ name: 'parent', description: 'Parent node token, wiki link or document link; the space root when omitted' },
			{ name: 'title', description: 'Node title' },
			{
				name: 'obj-type',
				description: `What the node holds: ${NODE_TYPES.join(', ')} (default docx); for a shortcut, the origin's type`,
			},
			{ name: 'shortcut-to', description: 'Create a shortcut to this node (token or wiki link)' },
		],
		select: (context) => feishuWikiNodeTools(createWrite(context)),
		steps: (context) => feishuWikiNodePlan(createWrite(context)),
	}),
	feishuCommand(['getWikiNode', 'copyWikiNode'], {
		group: 'wiki node',
		name: 'copy',
		argument: 'node',
		description:
			'Copy one wiki node (not its children) to a space root (--to-space) or under a node (--to-parent), keeping ' +
			'its title unless --title',
		examples: [
			{
				command:
					'woctl feishu wiki node copy wikcnXXXX --to-parent wikcnYYYY --title "Plan (copy)" --yes --confirm-high-risk',
			},
		],
		options: [
			spaceOption('Source space ID or link'),
			nodeTypeOption,
			...targetOptions,
			{ name: 'title', description: 'Title of the copy' },
		],
		select: (context) => feishuWikiNodeTools({ tool: 'copyWikiNode', ...nodeTarget(context) }),
		steps(context) {
			const { token, ...where } = nodeTarget(context);
			const destination = target(context);
			if ((destination.targetSpaceId === undefined) === (destination.targetParentToken === undefined))
				throw new ServiceCliInputError('Provide one of --to-space or --to-parent');
			const title = serviceCliString(context.options, 'title');
			return feishuWikiNodePlan({
				tool: 'copyWikiNode',
				...where,
				input: (found) => ({
					...nodeFound(token)(found),
					...destination,
					...(title === undefined ? {} : { title }),
				}),
			});
		},
	}),
	feishuCommand(['getWikiNode', 'moveWikiNode'], {
		group: 'wiki node',
		name: 'move',
		argument: 'node',
		description:
			'Move a wiki node with its children under a node (--to-parent) or to a space root (--to-space), across spaces too',
		examples: [{ command: 'woctl feishu wiki node move wikcnXXXX --to-parent wikcnYYYY --yes' }],
		options: [spaceOption('Source space ID or link'), nodeTypeOption, ...targetOptions],
		select: (context) => feishuWikiNodeTools({ tool: 'moveWikiNode', ...nodeTarget(context) }),
		steps(context) {
			const { token, ...where } = nodeTarget(context);
			const destination = target(context);
			if (destination.targetSpaceId === undefined && destination.targetParentToken === undefined)
				throw new ServiceCliInputError('Provide --to-space or --to-parent');
			return feishuWikiNodePlan({
				tool: 'moveWikiNode',
				...where,
				input: (found) => ({ ...nodeFound(token)(found), ...destination }),
			});
		},
	}),
	feishuCommand(['getWikiNode', 'renameWikiNode'], {
		group: 'wiki node',
		name: 'rename',
		argument: 'node',
		description: 'Rename a wiki node (Feishu documents doc and docx nodes and shortcuts)',
		examples: [
			{ command: 'woctl feishu wiki node rename https://acme.feishu.cn/wiki/wikcnXXXX --title "Plan v2" --yes' },
		],
		options: [spaceOption('Space ID or link'), nodeTypeOption, { name: 'title', description: 'Required new title' }],
		select: (context) => feishuWikiNodeTools({ tool: 'renameWikiNode', ...nodeTarget(context) }),
		steps(context) {
			const { token, ...where } = nodeTarget(context);
			const title = feishuRequired(context.options, 'title');
			return feishuWikiNodePlan({
				tool: 'renameWikiNode',
				...where,
				input: (found) => ({ ...nodeFound(token)(found), title }),
			});
		},
	}),
	feishuCommand([...FEISHU_WIKI_DELETE_TOOLS, 'getWikiTask'], {
		group: 'wiki node',
		name: 'delete',
		argument: 'node',
		description:
			'Delete a wiki node and its children (--keep-children lifts them to the parent): the node is looked up first, ' +
			'then deleted; an asynchronous deletion answers status pending with its task_id, which --wait follows',
		examples: [
			{
				command: 'woctl feishu wiki node delete https://acme.feishu.cn/wiki/wikcnXXXX --yes --confirm-high-risk --wait',
			},
			{ command: 'woctl feishu wiki node delete doxcnXXXX --obj-type docx --keep-children --yes --confirm-high-risk' },
		],
		options: [
			spaceOption('Space ID or link the node must be in'),
			nodeTypeOption,
			{
				name: 'keep-children',
				type: 'boolean',
				description: 'Lift the children to the parent instead of deleting them',
			},
			feishuWaitOption,
		],
		// The task read is gated only when --wait follows it.
		select: ({ options }) =>
			options.wait === true ? [...FEISHU_WIKI_DELETE_TOOLS, 'getWikiTask'] : [...FEISHU_WIKI_DELETE_TOOLS],
		async orchestrate(context, { dryRun, label }) {
			const { token, objType } = nodeArg(context, 'Node');
			const spaceId = spaceValue(context, 'space');
			const input = {
				token,
				objType,
				...(spaceId === undefined ? {} : { spaceId }),
				includeChildren: feishuFlag(context.options, 'keep-children') !== true,
				...(context.options.wait === true ? {} : { wait: false as const }),
			};
			if (dryRun) return (service, options) => feishuDeleteWikiNode(service, input, { ...options, dryRun: true });
			const selection = feishuSelectionFlags(context);
			return async (client, { signal }) => {
				// Not a dry run, so never a preview.
				const result = (await wikiTaskRun(label, selection, () =>
					feishuDeleteWikiNode(client, input, { signal }),
				)) as FeishuDeleteWikiNodeResult;
				if (result.status === 'done' || result.status === 'pending') return result;
				throw wikiTaskEnded(label, 'deleteWikiNode', result, selection, {
					space_id: result.space_id,
					token: result.token,
				});
			};
		},
	}),
	feishuCommand(['moveDocsToWiki', 'getWikiTask'], {
		group: 'wiki',
		name: 'move-docs',
		argument: 'document',
		description:
			'Move a Drive document (a link, or a token with --obj-type) into a wiki space, at its root or under --parent; ' +
			'the result says done (with the new wiki_token), applied (a move request sent to the owner, --apply), or ' +
			'pending with the task_id that --wait follows, and names the moved document (source). A move is never ' +
			'rolled back: to undo it, move the node out with wiki node move-to-drive <wiki_token> --folder <folder> (the ' +
			'old folder cannot be read, so note it before moving)',
		examples: [
			{
				command:
					'woctl feishu wiki move-docs https://acme.feishu.cn/docx/doxcnXXXX --space 7034502641455497244 --yes --wait',
			},
		],
		options: [
			{ name: 'space', description: 'Required target space ID or link' },
			{ name: 'parent', description: 'Parent node token or wiki link; the space root when omitted' },
			{ name: 'obj-type', description: `Type of a bare document token: ${DOC_TYPES.join(', ')}; a link names its own` },
			{
				name: 'apply',
				type: 'boolean',
				description: 'Without permission to move it now, send the owner a move request (it moves once approved)',
			},
			feishuWaitOption,
		],
		// The task read is gated only when --wait follows it.
		select: ({ options }) => (options.wait === true ? ['moveDocsToWiki', 'getWikiTask'] : ['moveDocsToWiki']),
		async orchestrate(context, { dryRun, label }) {
			const explicit = feishuEnum(context.options, 'obj-type', DOC_TYPES);
			const { token, kind } = feishuRefToken(context, feishuArg(context.args, 0, 'Document'), 'Document', DOC_TYPES);
			if (kind && explicit && kind !== explicit)
				throw new ServiceCliInputError(`--obj-type ${explicit} does not match the ${kind} link`);
			const objType = kind ?? explicit;
			if (!objType) throw new ServiceCliInputError(`--obj-type is required for a bare token: ${DOC_TYPES.join(', ')}`);
			const parent = nodeValue(context, 'parent');
			const move = {
				spaceId: feishuWikiSpaceRef(context, feishuRequired(context.options, 'space'), '--space'),
				objType,
				objToken: token,
				...(parent === undefined ? {} : { parentWikiToken: parent }),
				...(feishuFlag(context.options, 'apply') ? { apply: true } : {}),
			};
			// Checked by the contract before anything is sent, a dry run included.
			feishuParseInput(FeishuServiceContract.moveDocsToWiki['~orpc'].inputSchema!, move);
			const input = { ...move, ...(context.options.wait === true ? {} : { wait: false as const }) };
			if (dryRun) return (service, options) => feishuMoveDocsToWiki(service, input, { ...options, dryRun: true });
			const selection = feishuSelectionFlags(context);
			return async (client, { signal }) => {
				// Not a dry run, so never a preview.
				const result = (await wikiTaskRun(label, selection, () =>
					feishuMoveDocsToWiki(client, input, { signal }),
				)) as FeishuMoveDocsToWikiResult;
				if (result.status !== 'failed' && result.status !== 'unknown') return result;
				throw wikiTaskEnded(label, 'moveDocsToWiki', result, selection, {
					space_id: move.spaceId,
					source: result.source,
				});
			};
		},
	}),
	feishuCommand('moveWikiNodeToDrive', {
		group: 'wiki node',
		name: 'move-to-drive',
		argument: 'node',
		description:
			"Move a wiki node out of its space into a Drive folder (the caller's root when omitted); it runs as a task " +
			"that --wait follows. The document leaves the wiki tree and takes the folder's permissions",
		examples: [{ command: 'woctl feishu wiki node move-to-drive wikcnXXXX --folder fldcnXXXX --yes --wait' }],
		options: [{ name: 'folder', description: "Target folder token or link; the caller's root when omitted" }],
		follow: wikiTaskFollow('move_wiki_to_docs'),
		input(context) {
			const folder = serviceCliString(context.options, 'folder');
			return {
				nodeToken: feishuWikiNodeRef(context, feishuArg(context.args, 0, 'Node'), 'Node', false).token,
				...(folder === undefined ? {} : { folderToken: feishuRefToken(context, folder, '--folder', ['folder']).token }),
			};
		},
	}),
];

export const feishuWikiWriteCommands = [...spaceCommands, ...memberCommands, ...nodeCommands];
