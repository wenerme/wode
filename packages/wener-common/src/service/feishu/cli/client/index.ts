import type { ServiceCallOptions, ServiceRuntimeClient } from '../../../runtime/types';
import {
	mergeServiceCallValue,
	SERVICE_IDENTITY_UNSUPPORTED,
	SERVICE_PRINCIPAL_UNSUPPORTED,
} from '../../../runtime/types';
import { hasDryRunFlag, isDryRunBypass, SERVICE_DRY_RUN_UNSUPPORTED } from '../../../runtime/dryRun';
import { feishuCall, feishuOutput, feishuTimeout } from '../../call';
import { FeishuServiceError, FeishuServiceErrorCodes, feishuInvalidInputMessage } from '../../errors';
import type { IFeishuService } from '../../IFeishuService';
import {
	type FeishuOperationName,
	type FeishuServiceCallOptions,
	FeishuServiceContract,
	FeishuServiceWireContract,
	FeishuWriteOperations,
} from '../../FeishuServiceContract';
import {
	decodeFeishuResource,
	encodeFeishuReplaceDriveFile,
	encodeFeishuUploadDocxImage,
	encodeFeishuUploadDriveFile,
	encodeFeishuUploadDriveFilePart,
	encodeFeishuUploadDriveMedia,
	encodeFeishuUploadFile,
	encodeFeishuUploadImage,
} from '../../transport';

const invalidInput = (issues?: readonly { path: readonly PropertyKey[] }[]) =>
	new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, feishuInvalidInputMessage(issues));

/** Native input → transport input; only binary uploads differ. Validation errors stay generic. */
function toWireInput(name: FeishuOperationName, input: unknown): unknown {
	try {
		if (name === 'uploadDriveFile') return encodeFeishuUploadDriveFile(input);
		if (name === 'replaceDriveFile') return encodeFeishuReplaceDriveFile(input);
		if (name === 'uploadDriveFilePart' || name === 'uploadDriveMediaPart')
			return encodeFeishuUploadDriveFilePart(input);
		if (name === 'uploadDriveMedia') return encodeFeishuUploadDriveMedia(input);
		if (name === 'uploadImage') return encodeFeishuUploadImage(input);
		if (name === 'uploadFile') return encodeFeishuUploadFile(input);
		if (name === 'uploadDocxImage') return encodeFeishuUploadDocxImage(input);
	} catch {
		throw invalidInput();
	}
	const parsed = FeishuServiceContract[name]['~orpc'].inputSchema!.safeParse(input);
	if (!parsed.success) throw invalidInput(parsed.error.issues);
	return parsed.data;
}

/** Wire values are canonical: `auto` is the absence of an identity, `me` and `bot` never cross the transport. */
function canonicalIdentity(value: string | undefined): string | undefined {
	if (value === undefined || value === 'auto') return undefined;
	return value === 'me' ? 'user' : value === 'bot' ? 'tenant' : value;
}

/** Transport output → native output; the binary download is decoded and re-validated. */
function fromWireOutput(name: FeishuOperationName, output: unknown): unknown {
	const wire = feishuOutput(FeishuServiceWireContract[name]['~orpc'].outputSchema!, output);
	if (
		name !== 'downloadMessageResource' &&
		name !== 'downloadDriveFile' &&
		name !== 'downloadDriveMedia' &&
		name !== 'downloadDriveExport'
	)
		return wire;
	try {
		return decodeFeishuResource(wire, name !== 'downloadMessageResource');
	} catch {
		throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Invalid Feishu service response');
	}
}

export async function createFeishuServiceToolClient(
	runtime: ServiceRuntimeClient,
	service: string,
	options: ServiceCallOptions & { readOnly?: boolean } = {},
): Promise<IFeishuService> {
	options.signal?.throwIfAborted();
	const schema = await runtime.getSchema({ params: { service } }, options);
	options.signal?.throwIfAborted();
	const controller = new AbortController();
	let closed = false;
	let closePromise: Promise<void> | undefined;
	async function call(
		name: FeishuOperationName,
		input: unknown,
		callOptions?: FeishuServiceCallOptions,
	): Promise<unknown> {
		if (closed)
			throw new FeishuServiceError(FeishuServiceErrorCodes.Closed, 'Feishu client is closed', { dispatched: false });
		if (!Object.hasOwn(schema.tools, name))
			throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu operation unavailable');
		const requestsPreview = hasDryRunFlag(input);
		if (FeishuWriteOperations.has(name) && options.readOnly !== false && !requestsPreview)
			throw new FeishuServiceError(FeishuServiceErrorCodes.ReadOnly, 'Selected service is read-only');
		let identity: string | undefined;
		let principal: string | undefined;
		try {
			identity = mergeServiceCallValue(
				'identity',
				canonicalIdentity(options.identity),
				canonicalIdentity(callOptions?.context?.identity),
			);
			principal = mergeServiceCallValue('principal', options.principal, callOptions?.context?.principal);
		} catch {
			throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, 'Conflicting Feishu call context');
		}
		if (identity !== undefined && !schema.identities?.includes(identity)) {
			throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, SERVICE_IDENTITY_UNSUPPORTED);
		}
		if (principal !== undefined && schema.principalBinding !== true) {
			throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, SERVICE_PRINCIPAL_UNSUPPORTED);
		}
		const timeout = feishuTimeout(callOptions);
		if (name === 'sendWebhook' && timeout !== undefined)
			throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidConfig, 'Feishu webhook does not support timeoutMs');
		// One signal (client close, constructor, call and timeout) bounds every await below, including
		// the schema read a preview needs.
		const signals = [controller.signal, options.signal, callOptions?.signal].filter((value): value is AbortSignal =>
			Boolean(value),
		);
		const deadline = new AbortController();
		if (timeout !== undefined) signals.push(deadline.signal);
		const signal = AbortSignal.any(signals);
		const timer =
			timeout === undefined
				? undefined
				: setTimeout(
						() =>
							deadline.abort(
								new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu request timed out'),
							),
						timeout,
					);
		try {
			return await feishuCall(signal, async () => {
				if (requestsPreview) {
					// Preview support comes from the runtime's latest declaration, read again for every preview:
					// a runtime downgraded after this client was created must not receive `dryRun` as a write.
					const declared = await runtime.getSchema({ params: { service } }, { signal });
					const tool = Object.hasOwn(declared.tools, name) ? declared.tools[name] : undefined;
					if (!isDryRunBypass(tool?.annotations?.supportsDryRun, input))
						throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, SERVICE_DRY_RUN_UNSUPPORTED);
				}
				const wireInput = toWireInput(name, input);
				const body = {
					toolName: name,
					input: wireInput,
					...(identity === undefined ? {} : { identity }),
					...(principal === undefined ? {} : { principal }),
				};
				return fromWireOutput(name, await runtime.call({ params: { service }, body }, { signal }));
			});
		} finally {
			if (timer !== undefined) clearTimeout(timer);
		}
	}
	const methods = Object.fromEntries(
		(Object.keys(FeishuServiceContract) as FeishuOperationName[]).map((name) => [
			name,
			(input: unknown, callOptions?: FeishuServiceCallOptions) => call(name, input, callOptions),
		]),
	) as Omit<IFeishuService, 'type' | 'readOnly' | 'close' | typeof Symbol.asyncDispose>;
	const client: IFeishuService = {
		...methods,
		type: 'feishu',
		readOnly: options.readOnly ?? true,
		close() {
			if (!closePromise) {
				closed = true;
				controller.abort(new FeishuServiceError(FeishuServiceErrorCodes.Closed, 'Feishu client is closed'));
				closePromise = Promise.resolve();
			}
			return closePromise;
		},
		[Symbol.asyncDispose]() {
			return client.close();
		},
	};
	return client;
}
