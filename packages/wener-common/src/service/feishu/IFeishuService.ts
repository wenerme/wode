import { defineServiceCapability } from '../registry/ServiceCapability';
import type { IFeishuServiceContract, FeishuServiceInputs } from './FeishuServiceContract';

export type FeishuSendMessageInput = FeishuServiceInputs['sendMessage'];
export type FeishuSendWebhookInput = FeishuServiceInputs['sendWebhook'];
export type FeishuRequestInput = FeishuServiceInputs['request'];

export interface IFeishuService extends AsyncDisposable, IFeishuServiceContract {
	readonly type: 'feishu';
	readonly readOnly: boolean;
	close(): Promise<void>;
}
export type FeishuService = IFeishuService;

/**
 * The shell command for Feishu operations, as fixed remedy hints and suggested commands name it. By convention the
 * shared Feishu CLI definition describes woctl's command tree: its examples and help name `woctl feishu` as well,
 * and every host (the woctl CLI and its web console) mounts it there. Hints take this one constant rather than a
 * host-supplied prefix, so they can never disagree with the examples.
 */
export const FeishuCliCommand = 'woctl feishu';

/** Capability key for `IFeishuService`; `registry.load(FeishuServiceCapability)` resolves to `IFeishuService`. */
export const FeishuServiceCapability = defineServiceCapability<IFeishuService>('feishu');
