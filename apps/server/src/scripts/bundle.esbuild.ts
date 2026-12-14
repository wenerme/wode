import { bundle } from '@wener/server/scripts/esbuild';

const SERVER = process.env.SERVER;
if (!SERVER) {
	throw new Error(`No server to bundle`);
}

await Promise.all(
	SERVER.split(',')
		.map((v) => v.trim())
		.map((v) =>
			bundle(v, (o) => {
				o.external ||= [];
				o.external.push(
					//
					'mariadb/callback',
					// The HTTP entrypoints use Hono; Nest is only used as an application context.
					'@nestjs/microservices',
					'@nestjs/websockets',
					'@nestjs/platform-express',
					// The SQLite dialect loads these only when invoked under Bun.
					'bun:sqlite',
					'kysely-bun-sqlite',
				);
			}),
		),
);
