export { FeishuTaskApi } from './task.gen';

/** A task or tasklist member: a user by `open_id` (or the requested ID type), or an app by `cli_` app ID. */
export interface FeishuTaskMember {
	id: string;
	/** Task: `assignee` or `follower`; tasklist: `editor` or `viewer`. */
	role?: string;
	/** `user` (default upstream), `app` or, for tasklists, `chat`. */
	type?: string;
}

/** A due or start time: milliseconds since the epoch; `is_all_day` keeps only its date (UTC). */
export interface FeishuTaskTime {
	timestamp: string | number;
	is_all_day?: boolean;
}
