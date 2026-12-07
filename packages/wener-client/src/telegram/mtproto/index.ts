import { Api, Logger, sessions, TelegramClient } from 'teleproto';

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

class SilentLogger extends Logger {
  override canSend(): boolean {
    return false;
  }

  override log(): void {}
}

function projectIdentity(user: unknown): TelegramMtprotoIdentity {
  if (!(user instanceof Api.User) || user.deleted) {
    throw new Error('Telegram did not return an active user');
  }
  const id = user.id.toString();
  if (!/^[1-9]\d*$/.test(id)) {
    throw new Error('Telegram did not return a valid user ID');
  }
  return {
    id,
    ...(typeof user.username === 'string' && { username: user.username }),
    ...(typeof user.firstName === 'string' && { firstName: user.firstName }),
    ...(typeof user.lastName === 'string' && { lastName: user.lastName }),
  };
}

async function withClient<T>(
  { apiId, apiHash }: TelegramMtprotoCredentials,
  serialized: string,
  failureMessage: string,
  run: (client: TelegramClient, session: sessions.StringSession, isActive: () => boolean) => Promise<T>,
): Promise<T> {
  let client: TelegramClient | undefined;
  let active = true;
  try {
    const session = new sessions.StringSession(serialized);
    client = new TelegramClient(session, apiId, apiHash, {
      baseLogger: new SilentLogger(),
      autoReconnect: false,
      catchUp: false,
    });
    if (!(await client.connect())) {
      throw new Error('Telegram connection failed');
    }
    return await run(client, session, () => active);
  } catch {
    // Neither SDK errors nor callback errors are safe to expose as a cause.
    throw new Error(failureMessage);
  } finally {
    active = false;
    try {
      await client?.destroy();
    } catch {
      // Cleanup must not replace the result or expose transport errors.
    }
  }
}

export async function loginTelegramMtproto(
  input: TelegramMtprotoCredentials & { onQr(url: string): Promise<void>; password(): Promise<string> },
): Promise<{ session: string; identity: TelegramMtprotoIdentity }> {
  return withClient(input, '', 'Telegram QR login failed', async (client, session, isActive) => {
    // The SDK races the QR callback against a refresh timer. Also observe a
    // callback rejection after that timer has won, without exposing its error.
    const qrFailure = Promise.withResolvers<never>();
    const user = await Promise.race([
      client.signInUserWithQrCode(
        { apiId: input.apiId, apiHash: input.apiHash },
        {
          qrCode: async ({ token }) => {
            if (!isActive()) return;
            try {
              await input.onQr(`tg://login?token=${token.toString('base64url')}`);
            } catch {
              qrFailure.reject(new Error('Telegram QR callback failed'));
            }
          },
          password: async () => {
            if (!isActive()) throw new Error('Telegram QR login is closed');
            return input.password();
          },
          onError: async () => true,
        },
      ),
      qrFailure.promise,
    ]);
    const identity = projectIdentity(user);
    const serialized = session.save();
    if (!serialized) {
      throw new Error('Telegram did not return a session');
    }
    return { session: serialized, identity };
  });
}

export async function getTelegramMtprotoIdentity(
  input: TelegramMtprotoCredentials & { session: string },
): Promise<TelegramMtprotoIdentity> {
  if (!input.session.trim()) {
    throw new Error('Telegram session is required');
  }
  return withClient(input, input.session, 'Telegram session identity lookup failed', async (client) => {
    const users: unknown = await client.invoke(
      new Api.InvokeWithoutUpdates({ query: new Api.users.GetUsers({ id: [new Api.InputUserSelf()] }) }),
    );
    return projectIdentity(Array.isArray(users) ? users[0] : undefined);
  });
}
