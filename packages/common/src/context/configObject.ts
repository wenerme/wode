import { isConfigRecord } from '@wener/common/service/config';
import { z } from 'zod';

export { CliConfigError, configErrorMessage, configObject, isConfigRecord } from '@wener/common/service/config';

/** Fail before parsing or rewriting a removed field; other configuration extensions remain open. */
export const withoutLegacyMcpServers = z.unknown().refine(
	(value) => !isConfigRecord(value) || !Object.hasOwn(value, 'mcpServers'),
	{ message: 'mcpServers is no longer supported; move entries to services with type: mcp' },
);
