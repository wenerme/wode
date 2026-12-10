import type { Api as TelegramApi, TelegramClient, Transport } from 'teleproto';
import { openTelegramProxy, type TelegramMtprotoProxy } from './proxy';

export type { TelegramMtprotoProxy } from './proxy';

type Telegram = typeof import('teleproto');

export interface TelegramMtprotoCredentials {
  apiId: number;
  apiHash: string;
}

export interface TelegramMtprotoIdentity {
  id: string;
  username?: string;
  firstName?: string;
  lastName?: string;
}

export interface TelegramMtprotoPasswordPrompt {
  attempt: number;
  hint?: string;
}

interface ConnectionOptions extends TelegramMtprotoCredentials {
  signal?: AbortSignal;
  proxy?: TelegramMtprotoProxy;
}

const messages = {
  CLIENT_UNAVAILABLE: 'Telegram MTProto client is unavailable; ensure teleproto is installed',
  CONNECTION_FAILED: 'Unable to connect to Telegram; check network access and proxy settings',
  CONNECTION_TIMEOUT: 'Timed out connecting to Telegram; check network access and proxy settings',
  PROXY_INVALID: 'Invalid Telegram proxy settings',
  PROXY_REJECTED: 'Telegram proxy refused the connection; check its settings or credentials',
  API_ID_INVALID: 'Telegram rejected the application credentials; check TELEGRAM_API_ID and TELEGRAM_API_HASH',
  FLOOD_WAIT: 'Telegram rate limited this request; wait before retrying',
  PASSWORD_HASH_INVALID: 'Telegram did not accept the two-step verification password',
  SESSION_REVOKED: 'The stored Telegram session is no longer authorized',
  SESSION_INVALID: 'The stored Telegram session is invalid',
  REQUEST_TIMEOUT: 'Telegram did not respond before the request timed out',
  INTERACTION_FAILED: 'Unable to display the Telegram QR code or read the password',
  LOGIN_FAILED: 'Telegram QR login failed',
  LOOKUP_FAILED: 'Unable to verify the stored Telegram session',
} as const;

export type TelegramMtprotoErrorCode = keyof typeof messages;

export class TelegramMtprotoError extends Error {
  override name = 'TelegramMtprotoError';

  constructor(readonly code: TelegramMtprotoErrorCode, readonly retryAfter?: number) {
    super(retryAfter === undefined ? messages[code] : `${messages[code]} (retry after ${retryAfter}s)`);
  }
}

function rpcCode(error: unknown): string | undefined {
  return error instanceof Error ? (error as Error & { errorMessage?: string }).errorMessage : undefined;
}

function safeError(error: unknown, fallback: TelegramMtprotoErrorCode): TelegramMtprotoError {
  if (error instanceof TelegramMtprotoError) return error;
  if (error instanceof Error && error.name === 'ProxyRejectedError') return new TelegramMtprotoError('PROXY_REJECTED');
  if (error instanceof Error && error.name === 'TimeoutError') return new TelegramMtprotoError('REQUEST_TIMEOUT');
  switch (rpcCode(error)) {
    case 'API_ID_INVALID':
    case 'API_ID_PUBLISHED_FLOOD': return new TelegramMtprotoError('API_ID_INVALID');
    case 'AUTH_KEY_UNREGISTERED':
    case 'AUTH_KEY_INVALID':
    case 'SESSION_EXPIRED':
    case 'SESSION_REVOKED': return new TelegramMtprotoError('SESSION_REVOKED');
    case 'PASSWORD_HASH_INVALID': return new TelegramMtprotoError('PASSWORD_HASH_INVALID');
    case 'FLOOD':
    case 'FLOOD_WAIT':
    case 'FLOOD_TEST_PHONE_WAIT': {
      const seconds = (error as { seconds?: unknown }).seconds;
      return new TelegramMtprotoError('FLOOD_WAIT', typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined);
    }
    default: return new TelegramMtprotoError(fallback);
  }
}

async function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  let abort!: () => void;
  const cancellation = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
  try {
    const value = await Promise.race([cancellation, work]);
    signal.throwIfAborted();
    return value;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function transport(tg: Telegram, proxy: TelegramMtprotoProxy | undefined, signal: AbortSignal): Transport {
  const base = !proxy ? new tg.TcpTransport() : proxy.type === 'mtproxy' ? new tg.MTProxyTransport(proxy)
    : new (class extends tg.Transport {
      override connect(target: Parameters<NonNullable<Transport['connect']>>[0]) {
        return openTelegramProxy(proxy, target, signal, () => new tg.errors.ProxyRejectedError('Telegram proxy refused the connection'));
      }
      override resolve(connection?: Parameters<Transport['resolve']>[0]) {
        return { ...super.resolve(connection), proxied: true };
      }
    })();
  return new (class extends tg.Transport {
    override resolve(connection?: Parameters<Transport['resolve']>[0]) {
      const route = base.resolve(connection);
      return {
        ...route,
        socket: class extends route.socket {
          private closed = false;

          override async connect(...args: Parameters<InstanceType<typeof route.socket>['connect']>) {
            signal.throwIfAborted();
            return untilAborted(super.connect(...args).then(async (value) => {
              // Some proxy handshakes can finish after disconnect(), before the socket was attached.
              if (this.closed || signal.aborted) {
                await super.close();
                throw new Error('Telegram connection closed');
              }
              return value;
            }), signal);
          }

          override async close() {
            this.closed = true;
            await super.close();
          }
        },
      };
    }
  })();
}

async function connected(work: () => Promise<unknown>, signal: AbortSignal): Promise<void> {
  const deadline = AbortSignal.timeout(12_000);
  const combined = AbortSignal.any([signal, deadline]);
  try {
    combined.throwIfAborted();
    await untilAborted(work(), combined);
  } catch (error) {
    signal.throwIfAborted();
    if (deadline.aborted) throw new TelegramMtprotoError('CONNECTION_TIMEOUT');
    throw safeError(error, 'CONNECTION_FAILED');
  }
}

function projectIdentity(Api: Telegram['Api'], user: unknown): TelegramMtprotoIdentity {
  if (!(user instanceof Api.User) || user.deleted) throw new Error('Telegram did not return an active user');
  const id = user.id.toString();
  if (!/^[1-9]\d*$/u.test(id)) throw new Error('Telegram did not return a valid user ID');
  return {
    id,
    ...(typeof user.username === 'string' && { username: user.username }),
    ...(typeof user.firstName === 'string' && { firstName: user.firstName }),
    ...(typeof user.lastName === 'string' && { lastName: user.lastName }),
  };
}

async function withClient<T>(
  options: ConnectionOptions,
  serialized: string,
  signal: AbortSignal,
  failure: TelegramMtprotoErrorCode,
  run: (tg: Telegram, client: TelegramClient, session: InstanceType<Telegram['sessions']['StringSession']>, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  let tg: Telegram;
  try {
    tg = await import('teleproto');
  } catch {
    signal.throwIfAborted();
    throw new TelegramMtprotoError('CLIENT_UNAVAILABLE');
  }
  const lifetime = new AbortController();
  const active = AbortSignal.any([signal, lifetime.signal]);
  let client: TelegramClient | undefined;
  try {
    active.throwIfAborted();
    let session: InstanceType<Telegram['sessions']['StringSession']>;
    try {
      session = new tg.sessions.StringSession(serialized);
    } catch {
      throw new TelegramMtprotoError('SESSION_INVALID');
    }
    try {
      client = new tg.TelegramClient(session, options.apiId, options.apiHash, {
        baseLogger: new (class extends tg.Logger {
          override canSend(): boolean { return false; }
          override log(): void {}
        })(),
        transport: transport(tg, options.proxy, active),
        autoReconnect: false, catchUp: false, connectionRetries: 1, timeout: 4, requestRetries: 1, floodSleepThreshold: 0,
      });
    } catch (error) {
      throw safeError(error, options.proxy ? 'PROXY_INVALID' : failure);
    }
    await connected(() => client!.connect(), active);
    return await run(tg, client, session, active);
  } catch (error) {
    signal.throwIfAborted();
    throw safeError(error, failure);
  } finally {
    lifetime.abort();
    try { await client?.destroy(); }
    catch { /* Never expose transport details from teardown. */ }
  }
}

interface LoginOptions extends ConnectionOptions {
  onQr(url: string, expiresAt: number): Promise<void>;
  password(prompt: TelegramMtprotoPasswordPrompt): Promise<string>;
}

/** Keep QR refresh cancellation local; teleproto's high-level QR helper leaves ref'ed sleep timers behind. */
async function signIn(
  { Api, events, password }: Telegram, client: TelegramClient, input: LoginOptions, signal: AbortSignal,
): Promise<TelegramApi.TypeUser> {
  const call = <R extends TelegramApi.AnyRequest>(request: R) => client.invoke(request, undefined, { abortSignal: signal, timeout: 12_000 });
  const exportToken = () => call(new Api.auth.ExportLoginToken({ apiId: input.apiId, apiHash: input.apiHash, exceptIds: [] }));
  const event = new events.Raw({ types: [Api.UpdateLoginToken] });
  let changed = false;
  let wake: (() => void) | undefined;
  const onUpdate = () => { changed = true; wake?.(); };
  client.addEventHandler(onUpdate, event);
  try {
    for (;;) {
      signal.throwIfAborted();
      changed = false;
      let result = await exportToken();
      if (result instanceof Api.auth.LoginTokenMigrateTo) {
        const { dcId, token } = result;
        // Telegram requires an unauthenticated connection to the new DC, not an exported authorization.
        await connected(() => client._switchDC(dcId), signal);
        result = await call(new Api.auth.ImportLoginToken({ token }));
      }
      if (result instanceof Api.auth.LoginTokenSuccess && result.authorization instanceof Api.auth.Authorization)
        return result.authorization.user;
      if (!(result instanceof Api.auth.LoginToken)) throw new TelegramMtprotoError('LOGIN_FAILED');
      if (changed) continue;
      const expiresAt = result.expires * 1000;
      try {
        await untilAborted(input.onQr(`tg://login?token=${result.token.toString('base64url')}`, expiresAt), signal);
      } catch {
        signal.throwIfAborted();
        throw new TelegramMtprotoError('INTERACTION_FAILED');
      }
      if (changed) continue;
      const refreshIn = Math.max(1_000, Math.min(30_000, expiresAt - Date.now()));
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await untilAborted(new Promise<void>((resolve) => { wake = resolve; timer = setTimeout(resolve, refreshIn); }), signal);
      } finally {
        clearTimeout(timer);
        wake = undefined;
      }
    }
  } catch (error) {
    if (rpcCode(error) !== 'SESSION_PASSWORD_NEEDED') throw error;
  } finally {
    client.removeEventHandler(onUpdate, event);
  }

  for (let attempt = 1; ; attempt++) {
    const parameters = await call(new Api.account.GetPassword());
    let entered: string;
    try {
      entered = await untilAborted(input.password({ hint: parameters.hint, attempt }), signal);
    } catch {
      signal.throwIfAborted();
      throw new TelegramMtprotoError('INTERACTION_FAILED');
    }
    try {
      signal.throwIfAborted();
      const check = await untilAborted(password.computeCheck(parameters, entered), signal);
      const result = await call(new Api.auth.CheckPassword({ password: check }));
      if (!(result instanceof Api.auth.Authorization)) throw new TelegramMtprotoError('LOGIN_FAILED');
      return result.user;
    } catch (error) {
      if (rpcCode(error) !== 'PASSWORD_HASH_INVALID' || attempt === 3) throw error;
    }
  }
}

export async function loginTelegramMtproto(input: LoginOptions): Promise<{ session: string; identity: TelegramMtprotoIdentity }> {
  return withClient(input, '', input.signal ?? AbortSignal.timeout(180_000), 'LOGIN_FAILED', async (tg, client, session, signal) => {
    const user = await signIn(tg, client, input, signal);
    const identity = projectIdentity(tg.Api, user);
    const saved = session.save();
    if (!saved) throw new TelegramMtprotoError('LOGIN_FAILED');
    return { session: saved, identity };
  });
}

export async function getTelegramMtprotoIdentity(input: ConnectionOptions & { session: string }): Promise<TelegramMtprotoIdentity> {
  if (!input.session.trim()) throw new TelegramMtprotoError('SESSION_INVALID');
  return withClient(input, input.session, input.signal ?? AbortSignal.timeout(20_000), 'LOOKUP_FAILED', async ({ Api }, client, _, signal) => {
    const users = await client.invoke(
      new Api.InvokeWithoutUpdates({ query: new Api.users.GetUsers({ id: [new Api.InputUserSelf()] }) }),
      undefined, { abortSignal: signal, timeout: 8_000 },
    );
    return projectIdentity(Api, Array.isArray(users) ? users[0] : undefined);
  });
}
