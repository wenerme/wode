import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { openTelegramProxy } from './proxy';

const request = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({ request }));

const { dial, socksHandshake } = vi.hoisted(() => ({ dial: vi.fn(), socksHandshake: vi.fn() }));
vi.mock('node:net', async (importOriginal) => ({ ...await importOriginal<typeof import('node:net')>(), createConnection: dial }));
vi.mock('socks', () => ({ SocksClient: { createConnection: socksHandshake } }));

it.each(['username', 'password'] as const)('rejects an oversized SOCKS5 %s before dialing', async (field) => {
  dial.mockClear();
  await expect(openTelegramProxy(
    { type: 'socks5', host: 'proxy.example.test', port: 1080, [field]: '界'.repeat(85) + 'x' },
    { host: '192.0.2.1', port: 443 }, new AbortController().signal, () => new Error('Proxy rejected'),
  )).rejects.toThrow(/^Proxy rejected$/u);
  expect(dial).not.toHaveBeenCalled();
});

it('allows SOCKS5 credentials of exactly 255 UTF-8 bytes', async () => {
  const socket = Object.assign(new EventEmitter(), { destroy: vi.fn() });
  const credential = '界'.repeat(85);
  dial.mockImplementationOnce(() => {
    queueMicrotask(() => socket.emit('connect'));
    return socket;
  });
  socksHandshake.mockResolvedValueOnce({ socket });
  await expect(openTelegramProxy(
    { type: 'socks5', host: 'proxy.example.test', port: 1080, username: credential, password: credential },
    { host: '192.0.2.1', port: 443 }, new AbortController().signal, () => new Error('Proxy rejected'),
  )).resolves.toBe(socket);
  expect(socksHandshake).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    proxy: expect.objectContaining({ userId: credential, password: credential }),
  }));
});

it('uses the HTTPS proxy name as SNI while sending the Telegram DC as the CONNECT target', async () => {
  const client = Object.assign(new EventEmitter(), { end: vi.fn(), destroy: vi.fn() });
  const socket = { unshift: vi.fn() };
  request.mockReturnValueOnce(client);
  const result = openTelegramProxy(
    { type: 'https', host: 'proxy.example.test', port: 8443 }, { host: '192.0.2.1', port: 443 },
    new AbortController().signal, () => new Error('Proxy rejected'),
  );
  expect(request).toHaveBeenCalledExactlyOnceWith({
    servername: 'proxy.example.test', hostname: 'proxy.example.test', port: 8443,
    path: '192.0.2.1:443', headers: { Host: '192.0.2.1:443' }, method: 'CONNECT', agent: false,
  });
  const head = Buffer.from('fixture payload');
  client.emit('connect', { statusCode: 200 }, socket, head);
  await expect(result).resolves.toBe(socket);
  expect(socket.unshift).toHaveBeenCalledExactlyOnceWith(head);
});
