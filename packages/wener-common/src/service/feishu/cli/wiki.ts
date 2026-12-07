import { type FeishuRefKind, isFeishuLink, parseFeishuRef } from '@wener/client/feishu/resolve';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuCliCommand } from '../IFeishuService';
import * as s from '../schema';
import { feishuCommand } from './command';
import { feishuAsRecord, feishuCallTool } from '../flows/bind';
import { feishuSelectionFlags, feishuShellQuote } from './command/follow';
import { feishuArg, feishuEnum, feishuOptions, feishuPageInput, feishuRequired } from './input';
import { feishuCliTable } from './output';
import { feishuAssertBrand } from './ref';
import { feishuNextCommands } from './resolve';

/**
 * Wiki reads, after lark-cli `wiki +space-list`, `+node-list` and `+node-get`: spaces by numeric ID (or a
 * `/wiki/space/<id>` link), nodes by token or `/wiki/<token>` link. `wiki space get my_library` finds the personal
 * library's ID; writes are in `wiki-write.ts`.
 */

/** Object links `wiki node` takes to find the node that holds that object (`obj_type`). */
const OBJECT_KINDS = [
	'docx',
	'doc',
	'sheet',
	'bitable',
	'mindnote',
	'file',
	'slides',
] as const satisfies readonly FeishuRefKind[];
type ObjectKind = (typeof OBJECT_KINDS)[number];
const OBJECT_TYPES = s.FeishuWikiObjectTypeSchema.options;

type RefContext = Pick<ServiceCliInputContext, 'serviceConfig'>;

/** A link, classified offline: whole, supported, of one of `kinds`, and of the selected service's brand. */
function link<K extends FeishuRefKind>(context: RefContext, value: string, kinds: readonly K[]) {
	const ref = parseFeishuRef(value);
	const kind = kinds.find((entry) => entry === ref.kind);
	if (!ref.supported || !ref.token || !kind) return undefined;
	feishuAssertBrand(context, ref.brand);
	return { token: ref.token, kind };
}

/**
 * A wiki node: its token or `/wiki/<token>` link (the link's token is the node token), with the kind a link names.
 * With `objects`, a document link (docx, sheet …) is taken as well. Messages name the argument, never the value.
 */
export function feishuWikiNodeRef(
	context: RefContext,
	value: string,
	label: string,
	objects: boolean,
): { token: string; kind?: 'wiki' | ObjectKind } {
	const trimmed = value.trim();
	if (!isFeishuLink(trimmed)) return { token: trimmed };
	const ref = link(context, trimmed, objects ? (['wiki', ...OBJECT_KINDS] as const) : (['wiki'] as const));
	if (!ref) throw new ServiceCliInputError(`${label} must be a ${objects ? 'wiki or document' : 'wiki'} link or token`);
	return ref;
}

/**
 * A space: its numeric ID or `/wiki/space/<id>` (or `/wiki/settings/<id>`) link. `my_library` is refused unless
 * `library` allows it, with a pointer to the command that resolves it.
 */
export function feishuWikiSpaceRef(context: RefContext, value: string, label: string, library = false): string {
	const trimmed = value.trim();
	if (trimmed === s.FEISHU_WIKI_MY_LIBRARY) {
		if (library) return trimmed;
		throw new ServiceCliInputError(
			`${label} takes a numeric space ID; find the personal library's with: ${FeishuCliCommand} --as user wiki space get my_library`,
		);
	}
	if (!isFeishuLink(trimmed)) return trimmed;
	const ref = link(context, trimmed, ['wiki_space']);
	if (!ref) throw new ServiceCliInputError(`${label} must be a numeric ID or a wiki space link`);
	return ref.token;
}
const wikiSpace = (context: Pick<ServiceCliInputContext, 'args' | 'serviceConfig'>) =>
	feishuWikiSpaceRef(context, feishuArg(context.args, 0, 'Space ID'), 'Space ID');

const NODE_TOKEN = /^[A-Za-z0-9_-]{1,256}$/u;
const SPACE_ID = /^\d{1,64}$/u;

/**
 * Follow-ups for a looked-up node: the commands for the object it holds (as `resolve` suggests them) and, when it has
 * children, listing them. Only identifiers of a checked shape go in, quoted for a shell.
 */
function wikiNodeNext(node: Record<string, unknown>, context: Pick<ServiceCliInputContext, 'options' | 'identity'>) {
	const { obj_type: kind, obj_token: token, node_token: nodeToken, space_id: spaceId, has_child: hasChild } = node;
	const next =
		typeof kind === 'string' && typeof token === 'string' && NODE_TOKEN.test(token)
			? feishuNextCommands({ kind: 'wiki', target: { kind, token } }, context)
			: [];
	if (
		hasChild === true &&
		typeof nodeToken === 'string' &&
		NODE_TOKEN.test(nodeToken) &&
		typeof spaceId === 'string' &&
		SPACE_ID.test(spaceId)
	) {
		const quote = feishuShellQuote;
		next.push(
			`${FeishuCliCommand} wiki nodes ${quote(spaceId)} --parent ${quote(nodeToken)}${feishuSelectionFlags(context)}`,
		);
	}
	return next;
}

export const feishuWikiCommands = [
	feishuCommand('listWikiSpaces', {
		pagination: {},
		group: 'wiki',
		name: 'spaces',
		description: 'List the wiki spaces the caller can see (the personal library is not listed)',
		examples: [{ command: 'woctl feishu wiki spaces --page-all --json' }],
		options: feishuOptions.page(50),
		table: feishuCliTable('wikiSpaces'),
		input: ({ options }) => feishuPageInput(options, 50),
	}),
	feishuCommand('listWikiNodes', {
		pagination: {},
		group: 'wiki',
		name: 'nodes',
		argument: 'space',
		description: 'List the child nodes at the root of a wiki space (its ID or space link), or under the --parent node',
		examples: [
			{ command: 'woctl feishu wiki nodes 7034502641455497244 --json' },
			{
				command:
					'woctl feishu wiki nodes 7034502641455497244 --parent https://acme.feishu.cn/wiki/wikcnXXXX --page-all --output jsonl',
			},
		],
		options: [
			{ name: 'parent', description: 'Parent node token or wiki link; lists its children instead of the root' },
			...feishuOptions.page(50),
		],
		table: feishuCliTable('wikiNodes'),
		input(context) {
			const spaceId = wikiSpace(context);
			const parent = context.options.parent === undefined ? undefined : feishuRequired(context.options, 'parent');
			return {
				spaceId,
				...(parent === undefined
					? {}
					: { parentNodeToken: feishuWikiNodeRef(context, parent, '--parent', false).token }),
				...feishuPageInput(context.options, 50),
			};
		},
	}),
	feishuCommand('getWikiNode', {
		group: 'wiki',
		name: 'node',
		argument: 'token-or-link',
		description:
			'Show a wiki node and the object it holds (obj_type, obj_token) with suggested next commands; a document link, ' +
			'or a bare object token with --obj-type, finds the node that holds that document',
		examples: [
			{ command: 'woctl feishu wiki node https://acme.feishu.cn/wiki/wikcnXXXX --json' },
			{ command: 'woctl feishu wiki node doxcnXXXX --obj-type docx' },
		],
		options: [
			{
				name: 'obj-type',
				description: `Type of a bare object token: ${OBJECT_TYPES.join(', ')} (default wiki, a node token); a link names its own`,
			},
		],
		table: feishuCliTable('wikiNode'),
		input(context) {
			const explicit = feishuEnum(context.options, 'obj-type', OBJECT_TYPES);
			const { token, kind } = feishuWikiNodeRef(context, feishuArg(context.args, 0, 'Token'), 'Token', true);
			if (kind && explicit && kind !== explicit)
				throw new ServiceCliInputError(`--obj-type ${explicit} does not match the ${kind} link`);
			// A node token is the default (`wiki`), sent without obj_type.
			const objType = (kind ?? explicit) === 'wiki' ? undefined : (kind ?? explicit);
			return { token, ...(objType ? { objType } : {}) };
		},
		run: (context, tool) => async (client, input, options) => {
			const result = feishuAsRecord(await feishuCallTool(client, tool, input, options));
			return { ...result, next: wikiNodeNext(feishuAsRecord(result.node), context) };
		},
	}),
];
