import type { ServiceSchema } from '../runtime/types';
import { SqlMethodInputs } from './SqlServiceContract';
import { SqlOperations } from './operations';

/** SQL-owned compatibility metadata; new operations derive directly from the oRPC router. */
export const SqlToolInputs = SqlMethodInputs;
export const SqlTools: ServiceSchema['tools'] = Object.fromEntries(
	Object.entries(SqlOperations).map(([name, operation]) => [name, structuredClone(operation.tool)]),
);
