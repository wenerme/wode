import { describe, expect, it, vi } from 'vitest';
import { previewConfigUrl, resolveConfigEnvString } from './configEnv';
import { type CliServiceConfig, normalizeCliServices, resolveCliServiceConfigEnv } from './ServiceConfig';

describe('service configuration environment references', () => {
	it('resolves exact env references recursively without changing the source', () => {
		const source = normalizeCliServices([{
			name: 'observe',
			type: 'openobserve',
			baseUrl: 'env://OBSERVE_URL',
			headers: { 'x-tenant': 'env://TENANT' },
			options: { accessToken: 'env://OBSERVE_TOKEN', nested: ['env://TENANT'] },
		}]).observe;
		const resolved = resolveCliServiceConfigEnv(source, (name) => ({
			OBSERVE_URL: 'https://observe.example.test',
			TENANT: 'example',
			OBSERVE_TOKEN: 'fixture-token',
		}[name]));
		expect(resolved).toMatchObject({
			baseUrl: 'https://observe.example.test',
			headers: { 'x-tenant': 'example' },
			options: { accessToken: 'fixture-token', nested: ['example'] },
		});
		expect(source.baseUrl).toBe('env://OBSERVE_URL');
		expect(source.options?.accessToken).toBe('env://OBSERVE_TOKEN');
	});

	it('does not resolve embedded references and reports missing variables', () => {
		const source = normalizeCliServices([{ name: 'demo', type: 'system', options: { value: 'prefix-env://TOKEN' } }]).demo;
		expect(resolveCliServiceConfigEnv(source, () => 'fixture')).toMatchObject({ options: { value: 'prefix-env://TOKEN' } });
		expect(() => resolveCliServiceConfigEnv(normalizeCliServices([{ name: 'demo', type: 'system', baseUrl: 'env://MISSING' }]).demo, () => undefined))
			.toThrow('Environment variable MISSING is unavailable');
	});

	it('expands canonical templates once, only in connection fields, and preserves source data', () => {
		const source = normalizeCliServices([{
			name: 'demo', type: 'http', title: '${env.DISPLAY}', id: '${env.DIAGNOSTIC}',
			baseUrl: 'https://${env.HOST}:${env.PORT}/v1/${env.ITEM}?q=${env.ITEM}',
			headers: { authorization: 'Bearer ${env.TOKEN}', 'x-literal': '$${env.IGNORED}', url: 'https://${env.ITEM}' },
			options: { nested: [{ value: 'a-${env.ITEM}-${env.NONE}' }], value: null },
		}]).demo;
		const env: Record<string, string> = { HOST: 'http.example.test', PORT: '8443', ITEM: 'a/b@x?query#p', TOKEN: '${env.DONT_RECURSE}', NONE: '' };
		const getEnv = vi.fn((name: string) => env[name]);
		const resolved = resolveCliServiceConfigEnv(source, getEnv);
		expect(resolved).toMatchObject({
			title: '${env.DISPLAY}', id: '${env.DIAGNOSTIC}',
			baseUrl: 'https://http.example.test:8443/v1/a%2Fb%40x%3Fquery%23p?q=a%2Fb%40x%3Fquery%23p',
			headers: { authorization: 'Bearer ${env.DONT_RECURSE}', 'x-literal': '${env.IGNORED}', url: 'https://a/b@x?query#p' },
			options: { nested: [{ value: 'a-a/b@x?query#p-' }], value: null },
		});
		expect(source.headers?.authorization).toBe('Bearer ${env.TOKEN}');
		for (const key of ['DISPLAY', 'IGNORED', 'DIAGNOSTIC', 'DONT_RECURSE']) expect(getEnv).not.toHaveBeenCalledWith(key);
		expect(() => normalizeCliServices([{ name: 'demo', type: '${env.TYPE}' }])).toThrow('Invalid service type');
	});

	it('keeps credentials and delimiters inside their URL components', () => {
		const template = 'https://${env.USER}:${env.PASS}@dav.example.test/files/';
		const env: Record<string, string> = { USER: 'fixture@sender', PASS: 'p%?@:/#&!' };
		expect(previewConfigUrl(template)).toBe('https://1:1@dav.example.test/files/');
		const resolved = new URL(resolveConfigEnvString(template, (name) => env[name], { url: true }));
		expect(resolved.origin).toBe('https://dav.example.test');
		expect(decodeURIComponent(resolved.username)).toBe(env.USER);
		expect(decodeURIComponent(resolved.password)).toBe(env.PASS);
		expect(resolveConfigEnvString('${env.URL}', () => 'https://example.test/a?b=c', { url: true })).toBe('https://example.test/a?b=c');
		expect(() => resolveConfigEnvString('${env.URL}', () => 'https://test\n.example.test/', { url: true })).toThrow('Invalid URL');
		for (const [value, envValue] of [
			['https://${env.HOST}/', 'another.test:8080'],
			['https://dav.example.test:${env.PORT}/', '443@another.test'],
			['https://dav.example.test:${env.PORT}/', '0'],
			['https://dav.example.test:${env.PORT}/', '00000'],
			['https://dav.example.test:${env.PORT}/', '0080'],
			['https://dav.example.test:${env.PORT}/', '65536'],
			['http://[${env.HOST}]:8080/', '::1'],
			['https://dav.example.test/root/${env.PATH}/', '..'],
			['${env.SCHEME}://dav.example.test/', 'https'],
			['${env.FS_ROOT}/files', 'webdavs://dav.example.test'],
		]) expect(() => resolveConfigEnvString(value, () => envValue, { url: true })).toThrow();
		expect(resolveConfigEnvString('http://[::1]:${env.PORT}/v1', () => '8443', { url: true })).toBe('http://[::1]:8443/v1');
		expect(previewConfigUrl('http://[::1]:${env.PORT}/v1')).toBe('http://[::1]:1/v1');
		expect(resolveConfigEnvString('${env.FS_ROOT}/files', () => '/srv', { url: true })).toBe('/srv/files');
		expect(new URL(previewConfigUrl('https://dav.${env.DOMAIN}:${env.PORT}/')!).hostname).toBe('dav.env');
	});

	it('recognizes only the env namespace and never exposes malformed tokens or lookup errors', () => {
		const getEnv = vi.fn(() => { throw new Error('fixture-secret'); });
		expect(resolveConfigEnvString('${HOME} {{HOME}} $HOME', getEnv)).toBe('${HOME} {{HOME}} $HOME');
		expect(resolveConfigEnvString('$${env.HOME}', getEnv)).toBe('${env.HOME}');
		expect(() => resolveConfigEnvString('${env.INVALID/fixture-secret}', getEnv)).toThrow(/^Invalid environment reference/u);
		expect(() => resolveConfigEnvString('${env.A}', getEnv)).toThrow(/^Unable to read environment variable A$/u);
	});

	it('interpolates ports after literal IPv6 addresses while keeping host references disallowed', () => {
		const template = 'https://${env.USER}@[::ffff:192.0.2.1]:${env.PORT}/';
		const resolve = (port: string) => resolveConfigEnvString(template, (name) => name === 'PORT' ? port : 'fixture@user', { url: true });
		expect(previewConfigUrl(template)).toBe('https://1@[::ffff:192.0.2.1]:1/');
		for (const port of ['1', '65535']) expect(resolve(port)).toBe(`https://fixture%40user@[::ffff:192.0.2.1]:${port}/`);
		for (const port of ['0', '01', '65536', '999999', '+2', '1.5', ' 80', '80\n', '１２', '443@elsewhere.test']) {
			expect(() => resolve(port)).toThrow(/^Invalid URL port reference$/u);
		}
		const getEnv = vi.fn();
		expect(() => resolveConfigEnvString('https://[2001:${env.HOST}]:${env.PORT}/', getEnv, { url: true }))
			.toThrow('Unsupported URL authority reference');
		expect(getEnv).not.toHaveBeenCalled();
	});

	it('validates the complete interpolated port, not just each substituted value', () => {
		const template = 'https://example.test:65${env.MIDDLE}${env.END}/';
		expect(previewConfigUrl(template)).toBe('https://example.test:6511/');
		const resolve = (end: string) => resolveConfigEnvString(template, (name) => name === 'END' ? end : '53', { url: true });
		expect(resolve('5')).toBe('https://example.test:65535/');
		expect(() => resolve('6')).toThrow(/^Invalid URL port reference$/u);
		const padded = 'https://[::1]:0${env.PORT}/';
		expect(() => previewConfigUrl(padded)).toThrow(/^Invalid URL port reference$/u);
		expect(() => resolveConfigEnvString(padded, () => '80', { url: true })).toThrow(/^Invalid URL port reference$/u);
	});

	it('maps legacy keys across provider aliases, ignores nats, and preserves explicitly deferred options', () => {
		const source = normalizeCliServices([{ name: 'dav', type: 'dav', options: {
			usernameEnv: 'OLD_USER', password: '${env.PASS}', data: { apiKeyEnv: 'not-a-provider-option' },
		} }]).dav;
		const lookup = vi.fn(() => 'user');
		expect(resolveCliServiceConfigEnv(source, lookup, { lazyOptions: ['password'] }).options).toEqual({
			username: 'user', password: '${env.PASS}', data: { apiKeyEnv: 'not-a-provider-option' },
		});
		expect(lookup.mock.calls).toEqual([['OLD_USER']]);
		expect(source.options).toHaveProperty('usernameEnv');
		expect(() => resolveCliServiceConfigEnv({ ...source, options: { ...source.options, username: 'another' } }, lookup, { provider: 'fs' }))
			.toThrow('Use either username or usernameEnv, not both');

		for (const [alias, legacyKey, canonicalKey] of [
			['prom', 'accessTokenEnv', 'accessToken'],
			['cf', 'apiTokenEnv', 'apiToken'],
			['tencent-cls', 'clientIdEnv', 'clientId'],
			['openai-speech', 'apiKeyEnv', 'apiKey'],
		] as const) {
			const cfg = normalizeCliServices([{ name: 'svc', type: alias, options: { [legacyKey]: 'SECRET_VAR' } }]).svc;
			expect(resolveCliServiceConfigEnv(cfg, (name) => (name === 'SECRET_VAR' ? 'resolved-val' : undefined)).options)
				.toEqual({ [canonicalKey]: 'resolved-val' });
		}

		// Brand-new nats service does not rewrite legacy *Env keys.
		const natsCfg = normalizeCliServices([{ name: 'bus', type: 'nats', options: { tokenEnv: 'NATS_TOKEN', passwordEnv: 'NATS_PASS' } }]).bus;
		const natsLookup = vi.fn(() => 'secret');
		expect(resolveCliServiceConfigEnv(natsCfg, natsLookup).options).toEqual({ tokenEnv: 'NATS_TOKEN', passwordEnv: 'NATS_PASS' });
		expect(natsLookup).not.toHaveBeenCalled();
	});

	it('enforces URL component safety on dataBaseUrl and adminBaseUrl options', () => {
		const gaCfg = normalizeCliServices([{
			name: 'ga',
			type: 'ga',
			options: {
				dataBaseUrl: 'https://${env.DATA_HOST}/v1beta',
				adminBaseUrl: 'https://${env.ADMIN_HOST}/v1beta',
			},
		}]).ga;
		expect(resolveCliServiceConfigEnv(gaCfg, (name) => name === 'DATA_HOST' ? 'analyticsdata.example.test' : 'analyticsadmin.example.test').options)
			.toEqual({
				dataBaseUrl: 'https://analyticsdata.example.test/v1beta',
				adminBaseUrl: 'https://analyticsadmin.example.test/v1beta',
			});
		expect(() => resolveCliServiceConfigEnv(gaCfg, () => 'evil.test:8080/injected')).toThrow(/Invalid URL hostname/u);
	});

	it('rejects environment-dependent routing before reading any values, including aliases', () => {
		const lookup = vi.fn(() => 'mysql');
		const configs: CliServiceConfig[] = [
			{ provider: 'sql', readOnly: true, options: { dialect: '${env.DRIVER}', password: '${env.SECRET}' } },
			{ provider: 'pg', readOnly: true, options: { dialect: '${env.DRIVER}' } },
			{ provider: 'mysql', readOnly: true, options: { dialect: '${env.DRIVER}' } },
			{ provider: 'sqlite', readOnly: true, options: { dialect: '${env.DRIVER}' } },
			{ provider: 'mariadb', readOnly: true, options: { dialect: '${env.DRIVER}' } },
			{ provider: 'clickhouse', readOnly: true, options: { dialect: '${env.DRIVER}' } },
			{ provider: 'mcp', readOnly: true, options: { transport: 'env://TRANSPORT' } },
		];
		for (const config of configs) expect(() => resolveCliServiceConfigEnv(config, lookup)).toThrow(/not supported in options\./u);
		expect(lookup).not.toHaveBeenCalled();
	});
});
