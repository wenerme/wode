import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTelegramMtprotoIdentity, loginTelegramMtproto } from './index';

const gram = vi.hoisted(() => {
  return {
    connect: vi.fn(),
    destroy: vi.fn(),
    invoke: vi.fn(),
    signIn: vi.fn(),
    session: vi.fn(),
    client: vi.fn(),
    User: class User {
      constructor(fields: object) {
        Object.assign(this, fields);
      }
    },
    InvokeWithoutUpdates: class InvokeWithoutUpdates {
      constructor(readonly args: object) {}
    },
    GetUsers: class GetUsers {
      constructor(readonly args: object) {}
    },
    InputUserSelf: class InputUserSelf {},
  };
});

vi.mock('teleproto', () => ({
  Api: {
    User: gram.User,
    InvokeWithoutUpdates: gram.InvokeWithoutUpdates,
    InputUserSelf: gram.InputUserSelf,
    users: { GetUsers: gram.GetUsers },
  },
  Logger: class Logger {},
  sessions: {
    StringSession: class StringSession {
      constructor(serialized: string) {
        gram.session(serialized);
      }
      save() {
        return 'opaque-session';
      }
    },
  },
  TelegramClient: class TelegramClient {
    constructor(...args: unknown[]) {
      gram.client(...args);
    }
    connect = gram.connect;
    destroy = gram.destroy;
    invoke = gram.invoke;
    signInUserWithQrCode = gram.signIn;
  },
}));

const credentials = { apiId: 123, apiHash: 'test-hash' };

describe('Telegram MTProto adapter', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    gram.connect.mockResolvedValue(true);
  });

  it('uses QR auth, forwards no password hint, and returns a projected identity and a StringSession', async () => {
    const user = new gram.User({ id: 9007199254740993n, firstName: 'Ada', phone: 'private' });
    const onQr = vi.fn().mockResolvedValue(undefined);
    const password = vi.fn().mockResolvedValue('test-password');
    gram.signIn.mockImplementation(async (auth, callbacks) => {
      expect(auth).toEqual(credentials);
      await callbacks.qrCode({ token: Buffer.from([255, 254]), expires: 0 });
      expect(await callbacks.password('private hint')).toBe('test-password');
      expect(await callbacks.onError(new Error('private error'))).toBe(true);
      return user;
    });

    await expect(loginTelegramMtproto({ ...credentials, onQr, password })).resolves.toEqual({
      session: 'opaque-session',
      identity: { id: '9007199254740993', firstName: 'Ada' },
    });
    expect(gram.session).toHaveBeenCalledExactlyOnceWith('');
    expect(onQr).toHaveBeenCalledExactlyOnceWith('tg://login?token=__4');
    expect(password).toHaveBeenCalledExactlyOnceWith();
    expect(gram.client.mock.calls[0][3].baseLogger.canSend('error')).toBe(false);
    expect(gram.destroy).toHaveBeenCalledTimes(1);
  });

  it('queries self without subscribing for updates using a restored session', async () => {
    gram.invoke.mockResolvedValue([new gram.User({ id: 72n, username: 'ada', lastName: 'Lovelace' })]);
    await expect(getTelegramMtprotoIdentity({ ...credentials, session: 'opaque-session' })).resolves.toEqual({
      id: '72',
      username: 'ada',
      lastName: 'Lovelace',
    });
    expect(gram.session).toHaveBeenCalledExactlyOnceWith('opaque-session');
    expect(gram.invoke).toHaveBeenCalledExactlyOnceWith(
      new gram.InvokeWithoutUpdates({ query: new gram.GetUsers({ id: [new gram.InputUserSelf()] }) }),
    );
    expect(gram.destroy).toHaveBeenCalledTimes(1);
  });

  it('rejects a revoked session or empty user without returning a sentinel or leaking the SDK error', async () => {
    gram.invoke.mockRejectedValueOnce(new Error('private session details')).mockResolvedValueOnce([{ id: 72n }]);
    for (let i = 0; i < 2; i++) {
      await expect(getTelegramMtprotoIdentity({ ...credentials, session: 'opaque-session' })).rejects.toMatchObject({
        message: 'Telegram session identity lookup failed',
      });
    }
    expect(gram.destroy).toHaveBeenCalledTimes(2);
  });

  it('sanitizes QR callback errors and prevents any subsequent QR callback after disposal', async () => {
    let emitQr!: (payload: { token: Buffer }) => Promise<void>;
    gram.signIn.mockImplementation(async (_, callbacks) => {
      emitQr = callbacks.qrCode;
      await emitQr({ token: Buffer.from('first') });
      return new Promise(() => {});
    });
    const onQr = vi.fn().mockRejectedValue(new Error('private callback details'));
    gram.destroy.mockRejectedValue(new Error('private cleanup details'));

    await expect(loginTelegramMtproto({ ...credentials, onQr, password: vi.fn() })).rejects.toMatchObject({
      message: 'Telegram QR login failed',
    });
    await emitQr({ token: Buffer.from('late') });
    expect(onQr).toHaveBeenCalledTimes(1);
    expect(gram.destroy).toHaveBeenCalledTimes(1);
  });
});
