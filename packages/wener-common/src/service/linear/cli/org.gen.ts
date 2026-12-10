// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearOrgMethodInputs } from '../schema/org.gen';
import { linearCommand } from './command';
import { linearParseInput, linearReadText } from './input';
import { linearCliTable } from './output';
import {
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
} from './spec-runtime';

// Keep generated helper references live even when a domain omits some parsers.
void [
	LinearOrgMethodInputs,
	linearParseInput,
	linearReadText,
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
];

export const linearOrgGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	getOrganization: linearCommand("getOrganization" as never, {
		group: "org",
		name: "get",
		description: "Get current organization details",
		examples: [
			{ command: "woctl linear org get", description: "Inspect the current Linear workspace." },
		],
		table: linearCliTable("organization"),
		input(context) {
			return {  } as never;
		},
	}),
	getRateLimitStatus: linearCommand("getRateLimitStatus" as never, {
		name: "rate-limit",
		description: "Show current API rate limit status",
		examples: [
			{ command: "woctl linear rate-limit", description: "Inspect API quota and rate limits." },
		],
		table: linearCliTable("rateLimit"),
		input(context) {
			return {  } as never;
		},
	}),
};

export const linearOrgCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearOrgGeneratedCommands.getOrganization!,
	linearOrgGeneratedCommands.getRateLimitStatus!,
];
