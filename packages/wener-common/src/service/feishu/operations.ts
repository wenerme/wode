import type { z } from 'zod';
import { defineContractOperation } from '../runtime/contract';
import type { ServiceCallOptions, ServiceOperation } from '../runtime/types';
import {
	type FeishuOperationName,
	type FeishuServiceCallOptions,
	FeishuServiceWireContract as wire,
} from './FeishuServiceContract';
import { type FeishuRequestedIdentity, FeishuRequestedIdentitySchema } from './auth';
import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';
import { FeishuServiceCapability, type IFeishuService } from './IFeishuService';
import {
	FeishuDownloadDriveExportInputSchema,
	FeishuDownloadDriveFileInputSchema,
	FeishuDownloadDriveMediaInputSchema,
	FeishuDownloadMessageResourceInputSchema,
} from './schema';
import {
	decodeFeishuReplaceDriveFile,
	decodeFeishuUploadDocxImage,
	decodeFeishuUploadDriveFile,
	decodeFeishuUploadDriveFilePart,
	decodeFeishuUploadDriveMedia,
	decodeFeishuUploadFile,
	decodeFeishuUploadImage,
	encodeFeishuResource,
} from './transport';

const capability = FeishuServiceCapability;

/** An identity the runtime did not validate is refused rather than mapped to a default. */
function requestedIdentity(value: string): FeishuRequestedIdentity {
	const parsed = FeishuRequestedIdentitySchema.safeParse(value);
	if (!parsed.success) throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, 'Invalid Feishu identity');
	return parsed.data;
}

/** Runtime options carry the canonical identity and the bound principal into the service context. */
function callOptions({ signal, identity, principal }: ServiceCallOptions): FeishuServiceCallOptions {
	if (identity === undefined && principal === undefined) return { signal };
	return {
		signal,
		context: {
			...(identity === undefined ? {} : { identity: requestedIdentity(identity) }),
			...(principal === undefined ? {} : { principal }),
		},
	};
}

/**
 * Dispatch a validated wire input. Binary procedures decode and encode at the transport boundary
 * with their own schemas; every other tool takes its wire input unchanged.
 */
async function invoke(
	name: FeishuOperationName,
	service: IFeishuService,
	input: unknown,
	options: FeishuServiceCallOptions,
): Promise<unknown> {
	switch (name) {
		case 'uploadImage':
			return service.uploadImage(decodeFeishuUploadImage(input), options);
		case 'uploadFile':
			return service.uploadFile(decodeFeishuUploadFile(input), options);
		case 'uploadDriveFile':
			return service.uploadDriveFile(decodeFeishuUploadDriveFile(input), options);
		case 'uploadDriveFilePart':
			return service.uploadDriveFilePart(decodeFeishuUploadDriveFilePart(input), options);
		case 'replaceDriveFile':
			return service.replaceDriveFile(decodeFeishuReplaceDriveFile(input), options);
		case 'uploadDriveMedia':
			return service.uploadDriveMedia(decodeFeishuUploadDriveMedia(input), options);
		// A media part has the same shape as a file part.
		case 'uploadDriveMediaPart':
			return service.uploadDriveMediaPart(decodeFeishuUploadDriveFilePart(input), options);
		case 'uploadDocxImage':
			return service.uploadDocxImage(decodeFeishuUploadDocxImage(input), options);
		case 'downloadMessageResource': {
			const value = FeishuDownloadMessageResourceInputSchema.parse(input);
			return encodeFeishuResource(await service.downloadMessageResource(value, options));
		}
		case 'downloadDriveFile': {
			const value = FeishuDownloadDriveFileInputSchema.parse(input);
			return encodeFeishuResource(await service.downloadDriveFile(value, options), true);
		}
		case 'downloadDriveMedia': {
			const value = FeishuDownloadDriveMediaInputSchema.parse(input);
			return encodeFeishuResource(await service.downloadDriveMedia(value, options), true);
		}
		case 'downloadDriveExport': {
			const value = FeishuDownloadDriveExportInputSchema.parse(input);
			return encodeFeishuResource(await service.downloadDriveExport(value, options), true);
		}
		default:
			// The runtime has validated the input against this tool's contract schema.
			return Reflect.apply(service[name], service, [input, options]);
	}
}

function project(name: FeishuOperationName): ServiceOperation<IFeishuService> {
	// Explicit schema bounds: the projection is shared by every procedure of the wire contract.
	return defineContractOperation<IFeishuService, z.ZodType, z.ZodType, unknown>({
		capability,
		contract: wire[name],
		invoke: (service, input, options) => invoke(name, service, input, callOptions(options)),
	});
}

/** Tools are projected from the wire contract, so every contract operation is exposed exactly once. */
export const FeishuOperations = Object.fromEntries(
	(Object.keys(wire) as FeishuOperationName[]).map((name) => [name, project(name)]),
) as Record<FeishuOperationName, ServiceOperation<IFeishuService>>;
