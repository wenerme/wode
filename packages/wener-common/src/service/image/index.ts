import { type ImageGenerator, ImageGenerationRequestSchema, ImageGenerationResultSchema } from '@wener/client/api/generate-image/schema';
import { oc } from '@orpc/contract';
import { defineServiceCapability } from '../registry';
import { defineContractOperation, type ServiceToolMeta } from '../runtime/contract';

export * from '@wener/client/api/generate-image/schema';

export interface ImageService extends ImageGenerator {
	readonly type: string;
	readonly readOnly: boolean;
}

const write: ServiceToolMeta = { writeRisk: 'write', destructiveHint: false };
export const ImageServiceCapability = defineServiceCapability<ImageService>('image');
export const ImageServiceContract = {
	'generate-image': oc.input(ImageGenerationRequestSchema).output(ImageGenerationResultSchema).meta(write),
};
export const ImageOperations = {
	'generate-image': defineContractOperation({
		capability: ImageServiceCapability,
		contract: ImageServiceContract['generate-image'],
		invoke: (service, input, options) => service.generate(input, options),
	}),
};
