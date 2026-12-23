export type AgentEnvironment = Readonly<Record<string, string | undefined>>;
export type AgentReasoningLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Launcher hints for diagnostics and presentation, not an authenticated identity. */
export interface AgentInfo {
	readonly name: string;
	readonly sessionId?: string;
	readonly threadId?: string;
	readonly provider?: string;
	readonly model?: string;
	readonly reasoningLevel?: AgentReasoningLevel;
	readonly version?: string;
}

type Marker = string | { key: string; pattern: RegExp; nonTTY?: true };

// Match std-env 4.3's detection order. Besides the older PATH hint, recognize Pi's documented process marker.
const rules: readonly (readonly [name: string, ...markers: Marker[]])[] = [
	['claude', 'CLAUDECODE', 'CLAUDE_CODE'],
	['replit', 'REPL_ID'],
	['gemini', 'GEMINI_CLI'],
	['codex', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_SESSION_ID'],
	['opencode', 'OPENCODE'],
	['pi', { key: 'PI_CODING_AGENT', pattern: /^(?:true|1)$/iu }, { key: 'PATH', pattern: /\.pi[\\/]agent/u }],
	['auggie', 'AUGMENT_AGENT'],
	['goose', 'GOOSE_PROVIDER'],
	['junie', 'JUNIE_DATA', 'JUNIE_SHIM_PATH'],
	['copilot', 'COPILOT_AGENT', 'COPILOT_CLI'],
	['devin', { key: 'EDITOR', pattern: /devin/u }],
	['cursor', 'CURSOR_AGENT'],
	['kiro', { key: 'TERM_PROGRAM', pattern: /kiro/u, nonTTY: true }],
];

const pi = {
	sessionId: 'PI_SESSION_ID',
	provider: 'PI_PROVIDER',
	model: 'PI_MODEL',
	reasoningLevel: 'PI_REASONING_LEVEL',
} as const;
const codex = { sessionId: 'CODEX_SESSION_ID', threadId: 'CODEX_THREAD_ID', version: 'CODEX_VERSION' } as const;

/** Explicit allowlist for hosts that snapshot their launch environment. Never includes session files or credentials. */
export const AgentEnvironmentKeys: readonly string[] = Object.freeze([...new Set([
	'AI_AGENT',
	...rules.flatMap(([, ...markers]) => markers.map((marker) => typeof marker === 'string' ? marker : marker.key)),
	...Object.values(pi),
	...Object.values(codex),
])]);

const reasoningLevels: readonly AgentReasoningLevel[] = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const label = /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/u;
const modelId = /^[A-Za-z0-9][A-Za-z0-9._+-]*(?:[/:][A-Za-z0-9][A-Za-z0-9._+-]*)*$/u;
const uuid = /^[0-9A-Fa-f]{8}-(?:[0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}$/u;
const version = /^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}(?:[-+][0-9A-Za-z.-]{1,32})?$/u;

function matching(value: string | undefined, pattern: RegExp): string | undefined {
	return value && value.length <= 128 && pattern.exec(value)?.[0] === value ? value : undefined;
}

/** Detect the enclosing agent from a supplied environment and terminal snapshot only. */
export function detectAgent(env?: AgentEnvironment, { stdoutIsTTY = false }: { stdoutIsTTY?: boolean } = {}): AgentInfo | undefined {
	if (!env) return undefined;
	const get = (key: string) => {
		const value = Object.hasOwn(env, key) ? env[key] : undefined;
		return typeof value === 'string' ? value : undefined;
	};
	const override = matching(get('AI_AGENT'), label)?.toLowerCase();
	const name = override === 'github_copilot_vscode_agent' || override === 'github_copilot_cloud_agent'
		? 'copilot'
		: override ?? rules.find(([, ...markers]) => markers.some((marker) => {
			if (typeof marker === 'string') return Boolean(get(marker));
			return !(marker.nonTTY && stdoutIsTTY) && marker.pattern.test(get(marker.key) ?? '');
		}))?.[0];
	if (!name) return undefined;
	if (name === 'pi') {
		const sessionId = matching(get(pi.sessionId), uuid);
		const provider = matching(get(pi.provider), label);
		const model = matching(get(pi.model), modelId);
		const reasoning = get(pi.reasoningLevel);
		const reasoningLevel = reasoningLevels.find((level) => level === reasoning);
		return {
			name,
			...(sessionId ? { sessionId } : {}),
			...(provider ? { provider } : {}),
			...(model ? { model } : {}),
			...(reasoningLevel ? { reasoningLevel } : {}),
		};
	}
	if (name === 'codex') {
		const sessionId = matching(get(codex.sessionId), uuid);
		const threadId = matching(get(codex.threadId), uuid);
		const harnessVersion = matching(get(codex.version), version);
		return {
			name,
			...(sessionId ? { sessionId } : {}),
			...(threadId ? { threadId } : {}),
			...(harnessVersion ? { version: harnessVersion } : {}),
		};
	}
	return { name };
}
