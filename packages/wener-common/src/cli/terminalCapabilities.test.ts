import { describe, expect, it } from 'vitest';
import { detectTerminalCapabilities, supportsTerminalColor } from './terminalCapabilities';

const tty = { kind: 'tty' as const, stdoutIsTTY: true };

describe('terminal capabilities', () => {
	it.each([
		[{ KITTY_WINDOW_ID: '1' }, 'kitty'],
		[{ TERM: 'xterm-kitty' }, 'kitty'],
		[{ TERM_PROGRAM: 'Ghostty' }, 'kitty'],
		[{ WEZTERM_PANE: '0' }, 'kitty'],
		[{ TERM_PROGRAM: 'iTerm.app' }, 'iterm2'],
		[{ LC_TERMINAL: 'iTerm2' }, 'iterm2'],
	])('detects an image-capable terminal from %j', (env, images) => {
		expect(detectTerminalCapabilities({ env, term: tty })).toMatchObject({
			images,
			hyperlinks: true,
			trueColor: true,
			multiplexer: null,
		});
	});
	it.each([{ TERM_PROGRAM: 'vscode' }, { TERM_PROGRAM: 'alacritty' }, { WT_SESSION: 'test' }, { VTE_VERSION: '7600' }])(
		'detects links but no image protocol from %j',
		(env) => {
			expect(detectTerminalCapabilities({ env, term: tty })).toMatchObject({ images: null, hyperlinks: true });
		},
	);
	it.each([
		[{ TMUX: 'test' }, 'tmux'],
		[{ TERM: 'screen-256color' }, 'screen'],
		[{ ZELLIJ: '0' }, 'zellij'],
		[{ ZELLIJ_PANE_ID: '0' }, 'zellij'],
		[{ ZELLIJ_SESSION_NAME: 'test' }, 'zellij'],
	])('suppresses automatic graphic/link protocols under multiplexers: %j', (env, multiplexer) => {
		expect(
			detectTerminalCapabilities({ env: { TERM_PROGRAM: 'ghostty', COLORTERM: 'truecolor', ...env }, term: tty }),
		).toMatchObject({ images: null, hyperlinks: false, trueColor: true, multiplexer });
	});
	it('prefers explicit TERM_PROGRAM over inherited host terminal env vars', () => {
		expect(
			detectTerminalCapabilities({
				env: {
					TERM_PROGRAM: 'vscode',
					GHOSTTY_RESOURCES_DIR: '/Applications/Ghostty.app',
					KITTY_WINDOW_ID: '1',
					WEZTERM_PANE: '0',
					ITERM_SESSION_ID: 'w0t0p0:abc',
				},
				term: tty,
			}),
		).toMatchObject({ images: null, hyperlinks: true, trueColor: true });
		expect(
			detectTerminalCapabilities({
				env: {
					TERM_PROGRAM: 'Apple_Terminal',
					GHOSTTY_RESOURCES_DIR: '/Applications/Ghostty.app',
					KITTY_WINDOW_ID: '1',
					WEZTERM_PANE: '0',
					ITERM_SESSION_ID: 'w0t0p0:abc',
				},
				term: tty,
			}),
		).toMatchObject({ images: null, hyperlinks: false, trueColor: false });
	});
	it('ignores disabled multiplexer flags, unknown/dumb terminals and redirected stdout', () => {
		expect(detectTerminalCapabilities({ env: { ZELLIJ: 'false', TERM_PROGRAM: 'ghostty' }, term: tty }).images).toBe(
			'kitty',
		);
		expect(detectTerminalCapabilities({ env: { TMUX: '0', TERM_PROGRAM: 'ghostty' }, term: tty }).images).toBe('kitty');
		expect(detectTerminalCapabilities({ env: { TERM: 'xterm-256color' }, term: tty })).toMatchObject({
			images: null,
			hyperlinks: false,
		});
		expect(detectTerminalCapabilities({ env: { TERM: ' dumb ', TERM_PROGRAM: 'ghostty' }, term: tty })).toMatchObject({
			images: null,
			hyperlinks: false,
			trueColor: false,
		});
		expect(
			detectTerminalCapabilities({ env: { TERM_PROGRAM: 'ghostty' }, term: { ...tty, stdoutIsTTY: false } }),
		).toMatchObject({ images: null, hyperlinks: false });
	});
	it('requires explicit advertisement for virtual terminals and does not leak host env or overrides', () => {
		const term = { kind: 'virtual' as const, stdoutIsTTY: true };
		const env = { TERM_PROGRAM: 'kitty', COLORTERM: 'truecolor', WT_SESSION: 'win-term', TERM: 'dumb' };
		expect(detectTerminalCapabilities({ env, term })).toMatchObject({
			images: null,
			hyperlinks: false,
			trueColor: false,
			term: '',
		});
		expect(
			detectTerminalCapabilities({
				env,
				term: { ...term, name: 'xterm-256color', capabilities: { images: 'kitty', hyperlinks: true, trueColor: true } },
			}),
		).toMatchObject({ images: 'kitty', hyperlinks: true, trueColor: true, term: 'xterm-256color' });
		expect(
			detectTerminalCapabilities({
				env: { TERM: 'xterm-256color' },
				term: { ...term, name: ' dumb ', capabilities: { images: 'kitty', hyperlinks: true, trueColor: true } },
			}),
		).toMatchObject({ images: null, hyperlinks: false, trueColor: false, term: 'dumb' });
		expect(detectTerminalCapabilities({ env, term }).hyperlinks).toBe(false);
	});
	it('uses only the supplied color settings including redirected output and TERM=dumb', () => {
		expect(supportsTerminalColor({ term: tty })).toBe(true);
		expect(supportsTerminalColor({ env: { NO_COLOR: '', FORCE_COLOR: '1' }, term: tty })).toBe(false);
		expect(supportsTerminalColor({ env: { FORCE_COLOR: '0' }, term: tty })).toBe(false);
		expect(supportsTerminalColor({ env: { FORCE_COLOR: '1' } })).toBe(true);
		expect(supportsTerminalColor({ env: { TERM: 'dumb' }, term: tty })).toBe(false);
		expect(supportsTerminalColor({ env: { TERM: ' dumb ' }, term: tty })).toBe(false);
		expect(
			supportsTerminalColor({
				env: { TERM: 'dumb' },
				term: { kind: 'virtual', stdoutIsTTY: true, name: 'xterm-256color' },
			}),
		).toBe(true);
		expect(
			supportsTerminalColor({
				env: { TERM: 'xterm-256color' },
				term: { kind: 'virtual', stdoutIsTTY: true, name: ' dumb ' },
			}),
		).toBe(false);
		expect(supportsTerminalColor({ term: { ...tty, colorDepth: 1 } })).toBe(false);
		expect(supportsTerminalColor()).toBe(false);
	});
});
