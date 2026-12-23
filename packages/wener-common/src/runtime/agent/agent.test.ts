import { describe, expect, it, vi } from 'vitest';
import { type AgentEnvironment, AgentEnvironmentKeys, detectAgent } from './index';

const sessionId = '01abcdef-2345-4789-8abc-0123456789ab';
const threadId = '01abcdef-9999-4789-8abc-0123456789ab';

describe('detectAgent', () => {
	it.each<[AgentEnvironment, string]>([
		[{ CLAUDECODE: '1' }, 'claude'],
		[{ CLAUDE_CODE: '1' }, 'claude'],
		[{ REPL_ID: 'fixture' }, 'replit'],
		[{ GEMINI_CLI: '1' }, 'gemini'],
		[{ CODEX_SANDBOX: 'fixture' }, 'codex'],
		[{ OPENCODE: '1' }, 'opencode'],
		[{ PI_CODING_AGENT: 'true' }, 'pi'],
		[{ PATH: '/home/fixture/.pi/agent/bin:/usr/bin' }, 'pi'],
		[{ PATH: 'C:\\fixture\\.pi\\agent\\bin' }, 'pi'],
		[{ AUGMENT_AGENT: '1' }, 'auggie'],
		[{ GOOSE_PROVIDER: 'fixture' }, 'goose'],
		[{ JUNIE_SHIM_PATH: 'fixture' }, 'junie'],
		[{ COPILOT_CLI: '1' }, 'copilot'],
		[{ EDITOR: 'devin' }, 'devin'],
		[{ CURSOR_AGENT: '1' }, 'cursor'],
		[{ TERM_PROGRAM: 'kiro' }, 'kiro'],
	])('recognizes marker fixture %j', (env, name) => {
		expect(detectAgent(env)).toEqual({ name });
	});

	it('honors an explicit label, then uses stable marker precedence', () => {
		const env = { CLAUDECODE: '1', CODEX_THREAD_ID: threadId, PI_CODING_AGENT: 'true' };
		expect(detectAgent(env)).toEqual({ name: 'claude' });
		expect(detectAgent({ ...env, AI_AGENT: 'Pi' })).toEqual({ name: 'pi' });
		expect(detectAgent({ ...env, AI_AGENT: 'GitHub_Copilot_VSCode_Agent' })).toEqual({ name: 'copilot' });
		expect(detectAgent({ ...env, AI_AGENT: 'custom-agent' })).toEqual({ name: 'custom-agent' });
		expect(detectAgent({ ...env, AI_AGENT: 'hidden\n' })).toEqual({ name: 'claude' });
		expect(detectAgent({ TERM_PROGRAM: 'kiro' }, { stdoutIsTTY: true })).toBeUndefined();
	});

	it('copies selected Pi metadata and separates Codex session and thread ids', () => {
		const env = {
			PI_CODING_AGENT: 'true', PI_SESSION_ID: sessionId, PI_PROVIDER: 'fixture-provider',
			PI_MODEL: 'fixture/model:preview', PI_REASONING_LEVEL: 'high', PI_SESSION_FILE: '/private/fixture.jsonl',
			CODEX_SESSION_ID: sessionId, CODEX_THREAD_ID: threadId, CODEX_VERSION: '0.140.0-alpha.6',
		};
		expect(detectAgent({ ...env, AI_AGENT: 'pi' })).toEqual({
			name: 'pi', sessionId, provider: 'fixture-provider', model: 'fixture/model:preview', reasoningLevel: 'high',
		});
		expect(detectAgent(env)).toEqual({ name: 'codex', sessionId, threadId, version: '0.140.0-alpha.6' });
		expect(detectAgent({ CODEX_SESSION_ID: sessionId })).toEqual({ name: 'codex', sessionId });
	});

	it('never reads session file, credential or unrelated metadata, and rejects malformed identifiers', () => {
		const env = {
			PI_CODING_AGENT: 'true', PI_SESSION_ID: `${sessionId}\n`, PI_PROVIDER: '../provider',
			PI_MODEL: 'https://user:fixture-secret@example.invalid', PI_REASONING_LEVEL: 'unknown',
			get PI_SESSION_FILE(): string { throw new Error('Unexpected session file read'); },
			get ANTHROPIC_API_KEY(): string { throw new Error('Unexpected credential read'); },
		};
		expect(detectAgent(env)).toEqual({ name: 'pi' });
		expect(detectAgent({ CLAUDECODE: '1', CLAUDE_SESSION_ID: sessionId })).toEqual({ name: 'claude' });
		expect(detectAgent({ CODEX_THREAD_ID: 'fixture-token' })).toEqual({ name: 'codex' });
		expect(AgentEnvironmentKeys).not.toContain('PI_SESSION_FILE');
		expect(AgentEnvironmentKeys).not.toContain('ANTHROPIC_API_KEY');
	});

	it('does not consult process state or inherited keys', () => {
		vi.stubEnv('AI_AGENT', 'claude');
		try {
			expect(detectAgent()).toBeUndefined();
			expect(detectAgent(Object.create({ AI_AGENT: 'pi' }))).toBeUndefined();
		} finally {
			vi.unstubAllEnvs();
		}
	});
});
