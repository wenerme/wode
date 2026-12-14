import type { CliTerminalInfo } from './CliRuntime';

export type TerminalImageProtocol = 'kitty' | 'iterm2';
export type TerminalMultiplexer = 'tmux' | 'screen' | 'zellij';

export interface TerminalCapabilities {
	images: TerminalImageProtocol | null;
	hyperlinks: boolean;
	trueColor: boolean;
	multiplexer: TerminalMultiplexer | null;
	termProgram: string;
	term: string;
}

export interface TerminalDetectionOptions {
	env?: Readonly<Record<string, string | undefined>>;
	term?: CliTerminalInfo;
}

function envFlag(value: string | undefined): boolean {
	const normalized = value?.trim().toLowerCase();
	return Boolean(normalized && !['0', 'false', 'no', 'off'].includes(normalized));
}

function isActiveZellijEnv(value: string | undefined): boolean {
	const normalized = value?.trim().toLowerCase();
	return Boolean(normalized && !['false', 'no', 'off'].includes(normalized));
}

function resolveTermName(env: Readonly<Record<string, string | undefined>>, output?: CliTerminalInfo): string {
	const termName = (output?.kind === 'virtual' ? output.name : (env.TERM ?? output?.name))?.trim();
	return termName?.toLowerCase() ?? '';
}

/** The caller samples the environment and output stream. No terminal queries, stdin access or global cache. */
export function detectTerminalCapabilities({
	env = {},
	term: output,
}: TerminalDetectionOptions = {}): TerminalCapabilities {
	const termProgram = (output?.program ?? env.TERM_PROGRAM ?? '').trim().toLowerCase();
	const term = resolveTermName(env, output);
	const colorTerm = env.COLORTERM?.trim().toLowerCase();
	const multiplexer =
		envFlag(env.TMUX) || term.startsWith('tmux')
			? 'tmux'
			: envFlag(env.STY) || term.startsWith('screen')
				? 'screen'
				: [env.ZELLIJ, env.ZELLIJ_SESSION_NAME, env.ZELLIJ_PANE_ID].some(isActiveZellijEnv)
					? 'zellij'
					: null;
	const caps: TerminalCapabilities = {
		images: null,
		hyperlinks: false,
		trueColor:
			output?.stdoutIsTTY === true &&
			(output.colorDepth === 24 ||
				(output.kind !== 'virtual' && (colorTerm === 'truecolor' || colorTerm === '24bit' || Boolean(env.WT_SESSION)))),
		multiplexer,
		termProgram,
		term,
	};
	// A virtual (for example just-bash) terminal must advertise capabilities explicitly, not inherit the user's GUI terminal.
	if (output?.stdoutIsTTY === true && output.kind !== 'virtual' && term !== 'dumb' && !multiplexer) {
		if (termProgram) {
			if (termProgram === 'kitty' || termProgram === 'ghostty' || termProgram === 'wezterm') {
				Object.assign(caps, { images: 'kitty', hyperlinks: true, trueColor: true });
			} else if (termProgram === 'iterm.app') {
				Object.assign(caps, { images: 'iterm2', hyperlinks: true, trueColor: true });
			} else if (termProgram === 'vscode' || termProgram === 'alacritty') {
				Object.assign(caps, { hyperlinks: true, trueColor: true });
			}
		} else if (
			env.KITTY_WINDOW_ID ||
			term === 'xterm-kitty' ||
			term.includes('ghostty') ||
			env.GHOSTTY_RESOURCES_DIR ||
			env.WEZTERM_PANE
		) {
			Object.assign(caps, { images: 'kitty', hyperlinks: true, trueColor: true });
		} else if (env.ITERM_SESSION_ID || env.LC_TERMINAL?.toLowerCase() === 'iterm2') {
			Object.assign(caps, { images: 'iterm2', hyperlinks: true, trueColor: true });
		} else if (env.WT_SESSION || Number(env.VTE_VERSION) >= 5000) {
			Object.assign(caps, { hyperlinks: true, trueColor: true });
		}
	}
	const advertised = output?.capabilities;
	if (advertised?.images !== undefined) caps.images = advertised.images;
	if (advertised?.hyperlinks !== undefined) caps.hyperlinks = advertised.hyperlinks;
	if (advertised?.trueColor !== undefined) caps.trueColor = advertised.trueColor;
	// Even a recognized terminal can have its stdout redirected. Only an explicit CLI mode may force control sequences.
	if (output?.stdoutIsTTY !== true || term === 'dumb')
		Object.assign(caps, { images: null, hyperlinks: false, trueColor: false });
	return caps;
}

/** Shared default ANSI color policy. An explicit command color choice still takes precedence. */
export function supportsTerminalColor({ env = {}, term }: TerminalDetectionOptions = {}): boolean {
	if (env.NO_COLOR !== undefined) return false;
	if (env.FORCE_COLOR !== undefined) return env.FORCE_COLOR === '' || envFlag(env.FORCE_COLOR);
	if (term?.stdoutIsTTY !== true || resolveTermName(env, term) === 'dumb') return false;
	return term.colorDepth === undefined || term.colorDepth > 1;
}
