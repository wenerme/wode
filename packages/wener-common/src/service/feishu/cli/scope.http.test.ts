import { describe, expect, it } from 'vitest';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import { createFeishuServiceToolClient } from './client';
import { feishuScopeHint, withFeishuScopeHint } from './command/scope';
import { cliContext, command, routeHarness, runCommand } from './routes.fixture';

/** Missing-scope failures (99991672 app scope, 99991679 user scope) name the scopes and the remedy, never upstream text. */
const denied =
	(code: number, subjects: string[] = []) =>
	() =>
		Response.json(
			{
				code,
				msg: 'Access denied: private upstream text https://evil.test',
				error: { log_id: 'L1', permission_violations: subjects.map((subject) => ({ subject })) },
			},
			{ status: 400 },
		);

describe('Feishu missing-scope failures', () => {
	it('carries upstream scopes and a console link for an app scope through the service', async () => {
		const test = routeHarness({ 'GET im/v1/chats/oc_1': denied(99991672, ['im:chat:readonly', 'im:chat']) });
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true, identity: 'tenant' });
		const error = await client.getChat({ chatId: 'oc_1' }).catch((failure: unknown) => failure);
		expect(error).toMatchObject({
			platformCode: 99991672,
			scopes: ['im:chat:readonly', 'im:chat'],
			scopeSource: 'upstream',
			consoleUrl:
				'https://open.feishu.cn/page/scope-apply?clientID=cli_fixture&scopes=im%3Achat%3Areadonly%2Cim%3Achat',
		});
		expect((error as Error).message).not.toContain('private upstream text');
		await test.runtime.close();
	});

	it('falls back to the catalog scopes of the operation when the upstream names none', async () => {
		const test = routeHarness({ 'GET im/v1/chats/oc_1': denied(99991679) });
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true, identity: 'user' });
		const error = await client.getChat({ chatId: 'oc_1' }).catch((failure: unknown) => failure);
		expect(error).toMatchObject({ platformCode: 99991679, scopeSource: 'catalog' });
		expect((error as FeishuServiceError).scopes).toContain('im:chat:readonly');
		// A user scope gets no console link: the user signs in again instead.
		expect((error as FeishuServiceError).consoleUrl).toBeUndefined();
		await test.runtime.close();
	});

	it('appends the app-scope remedy with the console link to a typed command failure', async () => {
		await expect(
			runCommand(
				'chat',
				'get',
				['oc_1'],
				{},
				{ 'GET im/v1/chats/oc_1': denied(99991672, ['im:chat:readonly']) },
				{
					identity: 'tenant',
				},
			),
		).rejects.toThrow(
			/code=99991672.*; the app has not been granted a required API scope \(any one of: im:chat:readonly\); apply for it at https:\/\/open\.feishu\.cn\/page\/scope-apply\?clientID=cli_fixture&scopes=im%3Achat%3Areadonly and release a new app version$/u,
		);
	});

	it('appends the sign-in remedy for a user scope, with the selection flags the user passed', async () => {
		const failure = runCommand(
			'chat',
			'get',
			['oc_1'],
			{ service: 'im' },
			{ 'GET im/v1/chats/oc_1': denied(99991679) },
			{ identity: 'user' },
		);
		await expect(failure).rejects.toThrow(
			/; the signed-in user has not granted a required scope \(any one of: [a-z:_., ]+; from the API catalog\); sign in again with it: woctl feishu auth login --scope [a-z:_.]+ --service im$/u,
		);
		await expect(failure).rejects.not.toThrow('private upstream text');
	});

	it('keeps the facts through a multi-step failure and names the scope there too', async () => {
		const routes = {
			'POST im/v1/images': () => ({ image_key: 'img_ok' }),
			'POST im/v1/messages': denied(99991672, ['im:message:send_as_bot']),
		};
		const test = routeHarness(routes);
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const send = await command('message', 'send').prepare(
			cliContext(
				[],
				{ chat: 'oc_1', image: './a.png', yes: true },
				{
					readBytes: async () => new Uint8Array([1, 2, 3]),
				},
			),
		);
		await expect(send(client, {})).rejects.toThrow(
			/failed at step 2 of 2 \(sendMessage\).*; the app has not been granted a required API scope \(any one of: im:message:send_as_bot\)/u,
		);
		await test.runtime.close();
	});

	it('reads the scopes back from the message when a transport kept only the message', async () => {
		// As a remote runtime would hand it over: the message with its fixed detail suffix, no structured fields.
		const remote = new FeishuServiceError(
			FeishuServiceErrorCodes.OperationFailed,
			'Feishu OpenAPI request failed (HTTP 400, code=99991672, log_id=L1, scopes=docx:document)',
		);
		const invoke = withFeishuScopeHint(
			async () => Promise.reject(remote),
			{ options: {} },
			{ tools: ['getDocxDocument'] },
		);
		await expect(invoke({} as never, {})).rejects.toThrow(
			"(any one of: docx:document); apply for it in the app's developer console and release a new app version",
		);
		// Without any scope in the message, the command's catalog entry still names them (when the catalog has one).
		const bare = new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'failed (code=99991679)');
		const fromCatalog = withFeishuScopeHint(
			async () => Promise.reject(bare),
			{ options: {} },
			{ ids: ['im.chats.get'] },
		);
		await expect(fromCatalog({} as never, {})).rejects.toThrow(
			/; from the API catalog\); sign in again with it: woctl feishu auth login --scope /u,
		);
		// Other failures pass through unchanged.
		const other = new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'failed (code=230002)');
		await expect(
			withFeishuScopeHint(async () => Promise.reject(other), { options: {} }, {})({} as never, {}),
		).rejects.toBe(other);
	});

	it('words the remedy from fixed templates only', () => {
		expect(feishuScopeHint({ code: 99991672, scopes: [] }, { options: {} })).toBe(
			"the app has not been granted a required API scope; apply for it in the app's developer console and release a new app version",
		);
		expect(feishuScopeHint({ code: 99991679, scopes: [] }, { options: { context: 'work' } })).toBe(
			'the signed-in user has not granted a required scope; sign in again with it: woctl feishu auth login --scope <scope> --context work',
		);
	});
});
