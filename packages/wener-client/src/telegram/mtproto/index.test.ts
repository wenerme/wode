import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getTelegramMtprotoIdentity, loginTelegramMtproto } from './index';

const tg = vi.hoisted(() => {
  const fields = <T extends object>() => class { constructor(readonly args: T) { Object.assign(this, args); } };
  return {
    connect: vi.fn(), destroy: vi.fn(), invoke: vi.fn(), client: vi.fn(), session: vi.fn(), switchDC: vi.fn(),
    addEventHandler: vi.fn(), removeEventHandler: vi.fn(), computeCheck: vi.fn(),
    Api: {
      User: fields(), InvokeWithoutUpdates: fields(), InputUserSelf: class {}, UpdateLoginToken: class {},
      auth: {
        ExportLoginToken: fields(), ImportLoginToken: fields(), LoginToken: fields<{ token: Buffer; expires: number }>(),
        LoginTokenSuccess: fields(), LoginTokenMigrateTo: fields(), Authorization: fields(), CheckPassword: fields(),
      },
      account: { GetPassword: class {} }, users: { GetUsers: fields() },
    },
  };
});

vi.mock('teleproto', () => ({
  Api: tg.Api,
  Logger: class {},
  Transport: class {},
  TcpTransport: class {},
  events: { Raw: class {} },
  password: { computeCheck: tg.computeCheck },
  sessions: { StringSession: class {
    constructor(serialized: string) { tg.session(serialized); }
    save() { return 'opaque-session'; }
  } },
  TelegramClient: class {
    constructor(...args: unknown[]) { tg.client(...args); }
    connect = tg.connect;
    destroy = tg.destroy;
    invoke = tg.invoke;
    _switchDC = tg.switchDC;
    addEventHandler = tg.addEventHandler;
    removeEventHandler = tg.removeEventHandler;
  },
}));

const credentials = { apiId: 123, apiHash: 'fixture-api-hash' };
const user = () => new tg.Api.User({ id: 9007199254740993n, firstName: 'Ada', phone: 'private' });
const authorization = () => new tg.Api.auth.Authorization({ user: user() });
const loggedIn = () => new tg.Api.auth.LoginTokenSuccess({ authorization: authorization() });
const token = (expires: number, bytes = [255, 254]) => new tg.Api.auth.LoginToken({ token: Buffer.from(bytes), expires });
const rpcError = (errorMessage: string, fields = {}) => Object.assign(new Error('private details'), { errorMessage, ...fields });

beforeEach(() => { vi.resetAllMocks(); tg.connect.mockResolvedValue(true); });
afterEach(() => vi.useRealTimers());

it('runs QR authorization and migration in process, cancels the refresh timer and saves only the active user', async () => {
  vi.useFakeTimers();
  const expires = Math.floor(Date.now() / 1000) + 30;
  const migratedToken = Buffer.from('migration token');
  tg.invoke.mockResolvedValueOnce(token(expires))
    .mockResolvedValueOnce(new tg.Api.auth.LoginTokenMigrateTo({ dcId: 4, token: migratedToken }))
    .mockResolvedValueOnce(loggedIn());
  const displayed = Promise.withResolvers<void>();
  const onQr = vi.fn(async () => { displayed.resolve(); });
  const result = loginTelegramMtproto({ ...credentials, onQr, password: vi.fn() });
  await displayed.promise;
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(1);
  tg.addEventHandler.mock.calls[0][0](new tg.Api.UpdateLoginToken());
  await expect(result).resolves.toEqual({ session: 'opaque-session', identity: { id: '9007199254740993', firstName: 'Ada' } });
  expect(onQr).toHaveBeenCalledExactlyOnceWith('tg://login?token=__4', expires * 1_000);
  expect(tg.switchDC).toHaveBeenCalledExactlyOnceWith(4);
  expect(tg.invoke.mock.lastCall?.[0]).toEqual(new tg.Api.auth.ImportLoginToken({ token: migratedToken }));
  expect(tg.session).toHaveBeenCalledExactlyOnceWith('');
  expect(tg.client.mock.calls[0][3]).toMatchObject({ autoReconnect: false, connectionRetries: 1, floodSleepThreshold: 0 });
  expect(tg.client.mock.calls[0][3].baseLogger.canSend()).toBe(false);
  expect(tg.removeEventHandler.mock.calls).toEqual(tg.addEventHandler.mock.calls);
  expect(tg.destroy).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('refreshes at token expiry, then promptly cancels without rendering another code', async () => {
  vi.useFakeTimers();
  const expires = Math.floor(Date.now() / 1000) + 2;
  tg.invoke.mockResolvedValueOnce(token(expires)).mockResolvedValueOnce(token(expires + 30, [1, 2]));
  const controller = new AbortController();
  const shown = Promise.withResolvers<void>();
  const onQr = vi.fn(async () => { shown.resolve(); });
  const pending = loginTelegramMtproto({ ...credentials, onQr, password: vi.fn(), signal: controller.signal });
  await shown.promise;
  await vi.advanceTimersByTimeAsync(2_000);
  expect(onQr).toHaveBeenCalledTimes(2);
  const cancelled = expect(pending).rejects.toThrow('Cancelled');
  controller.abort(new Error('Cancelled'));
  await cancelled;
  expect(tg.destroy).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not render an already scanned QR and retries only an incorrect two-step password', async () => {
  tg.invoke.mockImplementationOnce(async () => {
    tg.addEventHandler.mock.calls[0][0](new tg.Api.UpdateLoginToken());
    return token(0);
  }).mockRejectedValueOnce(rpcError('SESSION_PASSWORD_NEEDED'))
    .mockResolvedValueOnce({ hint: 'fixture hint' }).mockRejectedValueOnce(rpcError('PASSWORD_HASH_INVALID'))
    .mockResolvedValueOnce({ hint: 'fixture hint' }).mockResolvedValueOnce(authorization());
  const onQr = vi.fn();
  const password = vi.fn().mockResolvedValueOnce('retry-password').mockResolvedValueOnce('fixture-password');
  await expect(loginTelegramMtproto({ ...credentials, onQr, password })).resolves.toMatchObject({ session: 'opaque-session' });
  expect(onQr).not.toHaveBeenCalled();
  expect(password.mock.calls).toEqual([[{ attempt: 1, hint: 'fixture hint' }], [{ attempt: 2, hint: 'fixture hint' }]]);
  expect(tg.computeCheck).toHaveBeenLastCalledWith({ hint: 'fixture hint' }, 'fixture-password');
  expect(tg.destroy).toHaveBeenCalledOnce();
});

it('queries self without subscribing for updates using a restored session', async () => {
  tg.invoke.mockResolvedValue([new tg.Api.User({ id: 72n, username: 'ada', lastName: 'Lovelace' })]);
  await expect(getTelegramMtprotoIdentity({ ...credentials, session: 'opaque-session' })).resolves.toEqual({
    id: '72', username: 'ada', lastName: 'Lovelace',
  });
  expect(tg.session).toHaveBeenCalledExactlyOnceWith('opaque-session');
  expect(tg.invoke).toHaveBeenCalledExactlyOnceWith(
    new tg.Api.InvokeWithoutUpdates({ query: new tg.Api.users.GetUsers({ id: [new tg.Api.InputUserSelf()] }) }),
    undefined, { abortSignal: expect.any(AbortSignal), timeout: 8_000 },
  );
  expect(tg.destroy).toHaveBeenCalledOnce();
});

it('classifies known errors without exposing transport text or inputs', async () => {
  tg.connect.mockRejectedValueOnce(new Error('private connect details'));
  const lookup = () => getTelegramMtprotoIdentity({ ...credentials, session: 'opaque-session' });
  await expect(lookup()).rejects.toMatchObject({ code: 'CONNECTION_FAILED', message: 'Unable to connect to Telegram; check network access and proxy settings' });
  tg.invoke.mockRejectedValueOnce(rpcError('SESSION_REVOKED')).mockRejectedValueOnce(rpcError('FLOOD', { seconds: 12 }));
  await expect(lookup()).rejects.toMatchObject({ code: 'SESSION_REVOKED', message: 'The stored Telegram session is no longer authorized' });
  await expect(lookup()).rejects.toMatchObject({ code: 'FLOOD_WAIT', retryAfter: 12 });
  expect(tg.destroy).toHaveBeenCalledTimes(3);
});

it('only accepts fixed, safe errors from a failing terminal callback and kills the connection on abort', async () => {
  tg.invoke.mockResolvedValueOnce(token(0));
  const password = vi.fn();
  await expect(loginTelegramMtproto({ ...credentials, onQr: vi.fn().mockRejectedValue(new Error('private QR')), password }))
    .rejects.toMatchObject({ code: 'INTERACTION_FAILED' });
  const controller = new AbortController();
  const connecting = Promise.withResolvers<void>();
  tg.connect.mockImplementationOnce(() => { connecting.resolve(); return new Promise(() => {}); });
  const result = expect(loginTelegramMtproto({ ...credentials, onQr: vi.fn(), password, signal: controller.signal })).rejects.toThrow('Cancelled');
  await connecting.promise;
  controller.abort(new Error('Cancelled'));
  await result;
  expect(tg.destroy).toHaveBeenCalledTimes(2);
  expect(password).not.toHaveBeenCalled();
});
