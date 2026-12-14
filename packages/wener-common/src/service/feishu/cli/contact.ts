import { type ServiceCliOptions, serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FEISHU_USER_BASICS_MAX } from '../schema';
import { feishuCommand } from './command';
import {
	feishuArg,
	feishuBoolean,
	feishuDepartmentIdType,
	feishuFlag,
	feishuOptions,
	feishuPageInput,
	feishuUserIdType,
} from './input';
import { feishuCliTable } from './output';

const departmentIds = [feishuOptions.userIdType, feishuOptions.departmentIdType];
const department = (options: ServiceCliOptions, departmentId: string) => ({
	departmentId,
	// The CLI keeps department_id as the default; the upstream default is open_department_id.
	userIdType: feishuUserIdType(options) ?? 'open_id',
	departmentIdType: feishuDepartmentIdType(options) ?? 'department_id',
});

/** Contact users and departments. */
export const feishuContactCommands = [
	feishuCommand(['getUser', 'batchGetUserBasics'], {
		group: 'user',
		name: 'get',
		arguments: '[user-id...]',
		description:
			'Get a contact user by id or --email; several ids (up to 10) or --basic return basic profiles (name, user_id) in one request',
		examples: [
			{ command: 'woctl feishu user get ou_xxx' },
			{ command: 'woctl feishu user get ou_a ou_b --json' },
			{ command: 'woctl feishu user get --email user@example.com' },
		],
		options: [
			feishuOptions.userIdType,
			{ name: 'email', description: 'Resolve the user by email instead of id (bot only)' },
			{ name: 'basic', type: 'boolean', description: 'Return basic profiles through basic_batch, also for one id' },
		],
		select: ({ args, options }) => (args.length > 1 || options.basic === true ? 'batchGetUserBasics' : 'getUser'),
		table: (value) =>
			feishuCliTable(Array.isArray((value as { users?: unknown }).users) ? 'userBasics' : 'user', 'users')(value),
		input({ args, options }, tool) {
			const ids = args.map((arg) => arg.trim()).filter(Boolean);
			const email = serviceCliString(options, 'email');
			if (tool === 'batchGetUserBasics') {
				if (email !== undefined) throw new ServiceCliInputError('--email takes no user ids and no --basic');
				if (!ids.length || ids.length !== args.length) throw new ServiceCliInputError('Provide non-empty user ids');
				if (ids.length > FEISHU_USER_BASICS_MAX)
					throw new ServiceCliInputError(`Provide at most ${FEISHU_USER_BASICS_MAX} user ids`);
				return { userIds: ids, userIdType: feishuUserIdType(options) };
			}
			const userId = ids[0];
			if ((userId === undefined) === (email === undefined))
				throw new ServiceCliInputError('Provide a user id or --email');
			return { userId, email, userIdType: feishuUserIdType(options) };
		},
	}),
	feishuCommand('getCurrentUser', {
		group: 'user',
		name: 'me',
		description: "Get the signed-in user's own profile; user identity only",
		examples: [{ command: 'woctl feishu user me --json' }],
		table: feishuCliTable('user'),
		input: () => ({}),
	}),
	feishuCommand('searchUsers', {
		pagination: {},
		group: 'user',
		name: 'search',
		arguments: '[query]',
		description:
			'Search users by keyword (at most 50 characters) and/or filters as the signed-in user; user identity only',
		examples: [
			{ command: "woctl feishu user search 'Alice' --json" },
			{ command: 'woctl feishu user search --has-chatted --page-all --output jsonl' },
		],
		options: [
			{
				name: 'user',
				description: 'open_id to look up or to restrict the query to; repeat up to 100',
				repeatable: true,
			},
			{ name: 'has-chatted', type: 'boolean', description: 'Only users you have chatted with' },
			{ name: 'has-enterprise-email', type: 'boolean', description: 'Only users with an enterprise email' },
			{ name: 'exclude-external', type: 'boolean', description: 'Leave out external (cross-tenant) users' },
			{ name: 'left-organization', type: 'boolean', description: 'Only users who have left the organization' },
			...feishuOptions.page(30),
		],
		table: feishuCliTable('userSearch'),
		input({ args, options }) {
			if (args.length > 1) throw new ServiceCliInputError('Quote a query with spaces as one argument');
			const query = args[0]?.trim() || undefined;
			const userIds = serviceCliStrings(options, 'user');
			const input = {
				query,
				userIds,
				hasChatted: feishuFlag(options, 'has-chatted'),
				hasEnterpriseEmail: feishuFlag(options, 'has-enterprise-email'),
				excludeExternalUsers: feishuFlag(options, 'exclude-external'),
				leftOrganization: feishuFlag(options, 'left-organization'),
				...feishuPageInput(options, 30),
			};
			if (
				!query &&
				!userIds &&
				!input.hasChatted &&
				!input.hasEnterpriseEmail &&
				!input.excludeExternalUsers &&
				!input.leftOrganization
			)
				throw new ServiceCliInputError('Provide a query or at least one filter');
			return input;
		},
	}),
	feishuCommand('batchGetUserId', {
		group: 'contact',
		name: 'batch-users',
		description: 'Look up user IDs as bot; provide repeatable --email or --mobile, not both',
		examples: [{ command: 'woctl feishu contact batch-users --email a@example.com --email b@example.com' }],
		options: [
			{ name: 'email', description: 'User email; repeat up to 50 times', repeatable: true },
			{ name: 'mobile', description: 'User mobile number; repeat up to 50 times', repeatable: true },
			feishuOptions.userIdType,
			{ name: 'include-resigned', description: 'Include resigned users', type: 'boolean' },
		],
		table: feishuCliTable('batchUsers'),
		input({ options }) {
			const emails = serviceCliStrings(options, 'email');
			const mobiles = serviceCliStrings(options, 'mobile');
			const fields = {
				userIdType: feishuUserIdType(options),
				includeResigned: feishuBoolean(options, 'include-resigned'),
			};
			if (emails !== undefined && mobiles === undefined) return { ...fields, emails };
			if (mobiles !== undefined && emails === undefined) return { ...fields, mobiles };
			throw new ServiceCliInputError('Provide exactly one of --email or --mobile');
		},
	}),
	feishuCommand('listDepartmentUsers', {
		pagination: {},
		group: 'contact',
		name: 'users',
		description: 'List users directly under a department',
		examples: [{ command: 'woctl feishu contact users --department od_xxx --department-id-type open_department_id' }],
		options: [
			{ name: 'department', description: 'Department ID (default: root 0)' },
			...departmentIds,
			...feishuOptions.page(50),
		],
		input: ({ options }) => ({
			...department(options, serviceCliString(options, 'department') ?? '0'),
			...feishuPageInput(options, 50),
		}),
	}),
	feishuCommand('getDepartment', {
		group: 'contact',
		name: 'department',
		argument: 'department-id',
		description: 'Get a contact department',
		options: departmentIds,
		input: ({ args, options }) => department(options, feishuArg(args, 0, 'Department id')),
	}),
	feishuCommand('listDepartments', {
		pagination: {},
		group: 'contact',
		name: 'departments',
		description: 'List child departments',
		options: [
			{ name: 'parent', description: 'Parent department ID (default: root 0)' },
			{ name: 'fetch-child', type: 'boolean', description: 'Include descendants' },
			...departmentIds,
			...feishuOptions.page(50),
		],
		input: ({ options }) => ({
			...department(options, serviceCliString(options, 'parent') ?? '0'),
			...feishuPageInput(options, 50),
			fetchChild: feishuFlag(options, 'fetch-child'),
		}),
	}),
];
