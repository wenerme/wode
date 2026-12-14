import * as React from 'react';
import Reconciler from 'react-reconciler';
import {
	ConcurrentRoot,
	ContinuousEventPriority,
	DefaultEventPriority,
	DiscreteEventPriority,
} from 'react-reconciler/constants.js';

const NoEventPriority = 0;

export interface NilNode<P = Record<string, unknown>> {
	type: string;
	props: P;
	children: NilNode[];
}

export interface HostContainer {
	head: NilNode | null;
}

interface HostConfig {
	type: string;
	props: Record<string, unknown>;
	container: HostContainer;
	instance: NilNode;
	textInstance: NilNode;
	suspenseInstance: NilNode;
	hydratableInstance: never;
	publicInstance: null;
	formInstance: never;
	hostContext: null;
	childSet: never;
	timeoutHandle: ReturnType<typeof setTimeout>;
	noTimeout: -1;
	TransitionStatus: null;
}

// react-reconciler exposes some sensitive props. We don't want them exposed in public instances
const REACT_INTERNAL_PROPS = ['ref', 'key', 'children'];
function getInstanceProps(props: Reconciler.Fiber['pendingProps']): HostConfig['props'] {
	const instanceProps: HostConfig['props'] = {};

	for (const key in props) {
		if (!REACT_INTERNAL_PROPS.includes(key)) instanceProps[key] = props[key];
	}

	return instanceProps;
}

const NO_CONTEXT: HostConfig['hostContext'] = null;

let currentUpdatePriority: number = NoEventPriority;

const reconciler = /* @__PURE__ */ Reconciler<
	HostConfig['type'],
	HostConfig['props'],
	HostConfig['container'],
	HostConfig['instance'],
	HostConfig['textInstance'],
	never, // ActivityInstance
	HostConfig['suspenseInstance'],
	HostConfig['hydratableInstance'],
	HostConfig['formInstance'],
	HostConfig['publicInstance'],
	HostConfig['hostContext'],
	HostConfig['childSet'],
	HostConfig['timeoutHandle'],
	HostConfig['noTimeout'],
	HostConfig['TransitionStatus'],
	undefined, // SuspendedState
	never, // RendererInspectionConfig
	never, // FormStateMarkerInstance
	never, // HoistableRoot
	never // Resource
>({
	rendererVersion: React.version,
	rendererPackageName: 'react-nil',
	extraDevToolsConfig: null,
	bindToConsole: (methodName, args) => () => Reflect.apply(Reflect.get(console, methodName), console, args),
	isPrimaryRenderer: false,
	warnsIfNotActing: false,
	supportsMutation: true,
	supportsPersistence: false,
	supportsHydration: false,
	scheduleTimeout: setTimeout,
	cancelTimeout: clearTimeout,
	noTimeout: -1,
	createInstance: (type, props) => ({ type, props: getInstanceProps(props), children: [] }),
	hideInstance() {},
	unhideInstance() {},
	createTextInstance: (value) => ({ type: 'text', props: { value }, children: [] }),
	hideTextInstance() {},
	unhideTextInstance() {},
	appendInitialChild: (parent, child) => parent.children.push(child),
	appendChild: (parent, child) => parent.children.push(child),
	appendChildToContainer: (container, child) => (container.head = child),
	insertBefore: (parent, child, beforeChild) => parent.children.splice(parent.children.indexOf(beforeChild), 0, child),
	removeChild: (parent, child) => parent.children.splice(parent.children.indexOf(child), 1),
	removeChildFromContainer: (container) => (container.head = null),
	getPublicInstance: (): HostConfig['publicInstance'] => null,
	getRootHostContext: (): HostConfig['hostContext'] => NO_CONTEXT,
	getChildHostContext: (): HostConfig['hostContext'] => NO_CONTEXT,
	shouldSetTextContent: () => false,
	finalizeInitialChildren: () => false,
	commitUpdate: (instance, _type, _prevProps, nextProps) => (instance.props = getInstanceProps(nextProps)),
	commitTextUpdate: (instance, _, value) => (instance.props.value = value),
	prepareForCommit: () => null,
	resetAfterCommit() {},
	preparePortalMount() {},
	clearContainer: (container) => (container.head = null),
	getInstanceFromNode: () => null,
	beforeActiveInstanceBlur() {},
	afterActiveInstanceBlur() {},
	detachDeletedInstance() {},
	prepareScopeUpdate() {},
	getInstanceFromScope: () => null,
	shouldAttemptEagerTransition: () => false,
	trackSchedulerEvent: () => {},
	resolveEventType: () => null,
	resolveEventTimeStamp: () => -1.1,
	requestPostPaintCallback() {},
	maySuspendCommit: () => false,
	maySuspendCommitOnUpdate: () => false,
	maySuspendCommitInSyncRender: () => false,
	preloadInstance: () => true, // true indicates already loaded
	startSuspendingCommit: () => undefined,
	suspendInstance() {},
	suspendOnActiveViewTransition() {},
	waitForCommitToBeReady: () => null,
	getSuspendedCommitReason: () => null,
	NotPendingTransition: null,
	HostTransitionContext: /* @__PURE__ */ React.createContext<HostConfig['TransitionStatus']>(null),
	setCurrentUpdatePriority(newPriority: number) {
		currentUpdatePriority = newPriority;
	},
	getCurrentUpdatePriority() {
		return currentUpdatePriority;
	},
	resolveUpdatePriority() {
		if (currentUpdatePriority !== NoEventPriority) return currentUpdatePriority;

		switch (typeof window !== 'undefined' && window.event?.type) {
			case 'click':
			case 'contextmenu':
			case 'dblclick':
			case 'pointercancel':
			case 'pointerdown':
			case 'pointerup':
				return DiscreteEventPriority;
			case 'pointermove':
			case 'pointerout':
			case 'pointerover':
			case 'pointerenter':
			case 'pointerleave':
			case 'wheel':
				return ContinuousEventPriority;
			default:
				return DefaultEventPriority;
		}
	},
	resetFormInstance() {},
});

reconciler.injectIntoDevTools();

// Report when an error was detected in a previous render
// https://github.com/facebook/react/pull/23207
function logRecoverableError(error: unknown): void {
	// In modern browsers, reportError will dispatch an error event,
	// emulating an uncaught JavaScript error.
	if (typeof reportError === 'function') {
		reportError(error);
	} else {
		// In older browsers and test environments, fallback to console.error.
		console.error(error);
	}
}

const container: HostContainer = { head: null };
const root = /* @__PURE__ */ reconciler.createContainer(
	container, // containerInfo
	ConcurrentRoot, // tag
	null, // hydrationCallbacks
	false, // isStrictMode
	null, // concurrentUpdatesByDefaultOverride
	'', // identifierPrefix
	logRecoverableError, // onUncaughtError
	logRecoverableError, // onCaughtError
	logRecoverableError, // onRecoverableError
	() => {}, // onDefaultTransitionIndicator
	null, // transitionCallbacks
);

/**
 * Renders a React element into a `null` root.
 */
export function render(element: React.ReactNode): HostContainer {
	reconciler.updateContainer(element, root, null);
	return container;
}

/**
 * Renders a React element into a foreign {@link HostContainer}.
 */
export function createPortal(element: React.ReactNode, container: HostContainer): React.JSX.Element {
	return <>{reconciler.createPortal(element, container, null, null)}</>;
}

/**
 * Force React to flush any updates inside the provided callback synchronously and immediately.
 */
export function flushSync<R>(fn: () => R): R {
	return reconciler.flushSyncFromReconciler(fn);
}
