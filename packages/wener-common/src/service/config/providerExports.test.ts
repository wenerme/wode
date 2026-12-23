import { FsServiceOptionsSchema } from '@wener/common/service/fs';
import { type FsServiceOptions, FsServiceOptionsSchema as DeepFsSchema } from '@wener/common/service/fs/FsServiceProvider';
import { SqlServiceOptionsSchema } from '@wener/common/service/sql';
import { SqlServiceOptionsSchema as DeepSqlSchema } from '@wener/common/service/sql/SqlServiceProvider';
import { expect, it } from 'vitest';

it('retains the options schema exports at the public provider subpaths', () => {
	const parsed: FsServiceOptions = DeepFsSchema.parse({ url: 'file:///fixture' });
	expect(parsed.url).toBe('file:///fixture');
	expect(DeepFsSchema).toBe(FsServiceOptionsSchema);
	expect(DeepSqlSchema).toBe(SqlServiceOptionsSchema);
});
