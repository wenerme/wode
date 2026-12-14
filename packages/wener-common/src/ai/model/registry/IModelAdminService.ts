import type { IModelRegistry } from './IModelRegistry';
import type { ModelRegistration, ModelRegistrationHandle } from './types';

export interface IModelAdminService extends IModelRegistry {
	register(model: ModelRegistration): ModelRegistrationHandle;
}
