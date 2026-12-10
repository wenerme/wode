import { type FeishuRef, parseFeishuRef } from '@wener/client/feishu/resolve';
import type { ServiceCliInputContext, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuCliCommand, type IFeishuService } from '../IFeishuService';
import { feishuGate } from './command';
import { feishuSelectionFlags, feishuShellQuote } from './command/follow';
import { withFeishuScopeHint } from './command/scope';
import { feishuArg } from './input';
import { feishuAssertBrand } from './ref';

/** Drive metadata types `drive stat` takes, by link kind. */
const STAT_TYPES: Readonly<Record<string, string>> = {
	doc: 'doc',
	bitable: 'bitable',
	mindnote: 'mindnote',
	slides: 'slides',
	file: 'file',
	folder: 'folder',
	docx: 'docx',
	sheet: 'sheet',
};

const quote = feishuShellQuote;

/**
 * Follow-up commands for a classified or resolved reference. Only checked tokens, validated hosts and the user's
 * own selection flags go into them, quoted for a shell; a wiki node points at the object behind it once resolved.
 */
export function feishuNextCommands(
	ref: {
		kind: string;
		token?: string;
		host?: string;
		extra?: FeishuRef['extra'];
		target?: { kind: string; token: string };
	},
	context: Pick<ServiceCliInputContext, 'options' | 'identity'>,
): string[] {
	const flags = feishuSelectionFlags(context);
	const cli = (args: string) => `${FeishuCliCommand} ${args}${flags}`;
	const kind: string = ref.target?.kind ?? ref.kind;
	const token = ref.target?.token ?? ref.token;
	if (!token) return [];
	const t = quote(token);
	const statType = Object.hasOwn(STAT_TYPES, kind) ? STAT_TYPES[kind] : undefined;
	const stat = statType ? [cli(`drive stat --file ${statType}:${t} --with-url`)] : [];
	switch (kind) {
		case 'docx':
			return [cli(`docs get ${t}`), cli(`docs export ${t} --output value --format markdown`)];
		case 'sheet':
			return [
				cli(`sheets get ${t}`),
				...(ref.extra?.sheet && !ref.target ? [cli(`sheets read ${t} ${quote(`${ref.extra.sheet}!A1:Z100`)}`)] : []),
			];
		case 'folder':
			return [cli(`drive list --folder ${t}`)];
		case 'bitable':
			// A Base link that names a table (`?table=`) also leads to its records; a wiki node's target has no table.
			return [
				cli(`base get ${t}`),
				cli(`base tables ${t}`),
				...(ref.extra?.table && !ref.target ? [cli(`base records ${t} ${quote(ref.extra.table)}`)] : []),
				...stat,
			];
		case 'file':
			return [...stat, cli(`drive download ${t} --out ./download`)];
		case 'wiki':
			// Offline, a wiki node still needs its lookup; the canonical link carries only the validated host and token.
			return ref.target ? [] : [cli(`resolve ${quote(ref.host ? `https://${ref.host}/wiki/${token}` : token)}`)];
		case 'chat':
			return [cli(`chat get ${t}`), cli(`message list --chat ${t}`)];
		case 'message':
			return [cli(`message get ${t}`)];
		case 'user':
			return [cli(`user get ${t}${token.startsWith('on_') ? ' --user-id-type union_id' : ''}`)];
		default:
			return stat;
	}
}

/** `woctl feishu resolve`: classify offline; only a wiki node needs the selected service, unless `--offline`. */
export const feishuResolveCommand: ServiceCliOperation<IFeishuService> = {
	name: 'resolve',
	argument: 'link-or-id',
	description:
		'Classify a Feishu or Lark link, applink, ID or token and suggest commands; a wiki link is looked up to find the ' +
		'object behind it (use --offline to stay local)',
	examples: [
		{ command: 'woctl feishu resolve https://acme.feishu.cn/wiki/wikcnXXXX --json' },
		{ command: 'woctl feishu resolve https://acme.feishu.cn/docx/doxcnXXXX --offline' },
	],
	options: [{ name: 'offline', type: 'boolean', description: 'Classify locally only, without the selected service' }],
	localOptions: ['offline'],
	prepare(context) {
		// A read: only the identity is checked, before the argument is looked at.
		feishuGate(context, 'resolveRef', 'resolve');
		const value = feishuArg(context.args, 0, 'Link or ID');
		if (value.length > 2048) throw new ServiceCliInputError('Link or ID is too long');
		const ref = parseFeishuRef(value);
		const withNext = <T extends Parameters<typeof feishuNextCommands>[0]>(result: T) => ({
			...result,
			next: feishuNextCommands(result, context),
		});
		const local = async () => withNext({ ...ref, resolved: false });
		if (context.options.offline === true) return Object.assign(async () => local(), { local });
		// Only a wiki node needs the API; everything else is answered here without calling the service.
		if (ref.kind !== 'wiki' || !ref.token) return async () => local();
		feishuAssertBrand(context, ref.brand);
		return withFeishuScopeHint(
			async (client, { signal }) => withNext(await client.resolveRef({ ref: value }, { signal })),
			context,
			{ tools: ['resolveRef'] },
		);
	},
};
