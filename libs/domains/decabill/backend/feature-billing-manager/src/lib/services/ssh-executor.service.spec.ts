import { EventEmitter } from 'events';

import { SSH_HOST_KEY_MISMATCH_ERROR } from '@forepath/decabill/backend/util-contributor-host';
import { waitForTcpPort } from '@forepath/shared/backend/util-tcp-port';
import { Client } from 'ssh2';

import { SshExecutorService, SshHostKeyMismatchError, sshHostKeyFingerprint } from './ssh-executor.service';

jest.mock('@forepath/shared/backend/util-tcp-port', () => ({
  waitForTcpPort: jest.fn(),
}));

jest.mock('ssh2', () => ({
  Client: jest.fn(),
}));

const mockedWaitForTcpPort = waitForTcpPort as jest.MockedFunction<typeof waitForTcpPort>;
const MockClient = Client as unknown as jest.Mock;

class FakeStream extends EventEmitter {
  stderr = new EventEmitter();
}

class FakeClient extends EventEmitter {
  exec = jest.fn();
  end = jest.fn();
  connect = jest.fn((_config: unknown) => this);
}

describe('SshExecutorService', () => {
  let service: SshExecutorService;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    service = new SshExecutorService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('waitUntilReachable', () => {
    it('resolves when TCP becomes reachable', async () => {
      mockedWaitForTcpPort.mockResolvedValue(undefined);

      await expect(service.waitUntilReachable('1.2.3.4', 22, { timeoutMs: 5_000 })).resolves.toBeUndefined();
      expect(mockedWaitForTcpPort).toHaveBeenCalledWith('1.2.3.4', 22, { timeoutMs: 5_000 });
    });

    it('uses the default timeout and remaps wait failures', async () => {
      mockedWaitForTcpPort.mockRejectedValue(new Error('Timed out waiting'));

      await expect(service.waitUntilReachable('1.2.3.4', 22)).rejects.toThrow(
        'Timed out waiting for SSH on 1.2.3.4:22 after 300000ms',
      );
    });
  });

  describe('exec', () => {
    it('resolves stdout/stderr/code when the remote command closes', async () => {
      const client = new FakeClient();
      const stream = new FakeStream();

      MockClient.mockImplementation(() => client);
      client.exec.mockImplementation((_command: string, cb: (err: Error | null, stream: FakeStream) => void) => {
        cb(null, stream);
      });

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true');

      client.emit('ready');
      stream.emit('data', Buffer.from('out'));
      stream.stderr.emit('data', Buffer.from('err'));
      stream.emit('close', 0);

      await expect(promise).resolves.toEqual({ stdout: 'out', stderr: 'err', code: 0 });
      expect(client.end).toHaveBeenCalled();
      expect(client.connect).toHaveBeenCalledWith(
        expect.objectContaining({
          host: '1.2.3.4',
          port: 22,
          username: 'root',
          privateKey: 'PRIVATE',
        }),
      );
    });

    it('writes the input to stdin and closes it; leaves stdin alone without input', async () => {
      const client = new FakeClient();
      const stream = Object.assign(new FakeStream(), { end: jest.fn() });

      MockClient.mockImplementation(() => client);
      client.exec.mockImplementation((_command: string, cb: (err: Error | null, stream: FakeStream) => void) => {
        cb(null, stream);
      });

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'cat', { input: 'payload\n' });

      client.emit('ready');
      stream.emit('close', 0);
      await promise;

      expect(client.exec).toHaveBeenCalledWith('cat', expect.any(Function));
      expect(stream.end).toHaveBeenCalledWith('payload\n');

      const other = new FakeClient();
      const otherStream = Object.assign(new FakeStream(), { end: jest.fn() });

      MockClient.mockImplementation(() => other);
      other.exec.mockImplementation((_command: string, cb: (err: Error | null, stream: FakeStream) => void) => {
        cb(null, otherStream);
      });

      const second = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true');

      other.emit('ready');
      otherStream.emit('close', 0);
      await second;

      expect(otherStream.end).not.toHaveBeenCalled();
    });

    it('rejects when client.exec fails', async () => {
      const client = new FakeClient();

      MockClient.mockImplementation(() => client);
      client.exec.mockImplementation((_command: string, cb: (err: Error | null, stream?: FakeStream) => void) => {
        cb(new Error('exec failed'));
      });

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true');

      client.emit('ready');

      await expect(promise).rejects.toThrow('exec failed');
      expect(client.end).toHaveBeenCalled();
    });

    it('rejects on connection error', async () => {
      const client = new FakeClient();

      MockClient.mockImplementation(() => client);

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true');

      client.emit('error', new Error('ECONNRESET'));

      await expect(promise).rejects.toThrow('ECONNRESET');
    });

    it('rejects when the command timeout elapses', async () => {
      const client = new FakeClient();

      MockClient.mockImplementation(() => client);

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'sleep 60', {
        commandTimeoutMs: 100,
      });
      const expectation = expect(promise).rejects.toThrow('SSH command timed out after 100ms');

      await jest.advanceTimersByTimeAsync(100);
      await expectation;
      expect(client.end).toHaveBeenCalled();
    });

    it('ignores a second settle after the command already finished', async () => {
      const client = new FakeClient();
      const stream = new FakeStream();

      MockClient.mockImplementation(() => client);
      client.exec.mockImplementation((_command: string, cb: (err: Error | null, stream: FakeStream) => void) => {
        cb(null, stream);
      });

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true', { commandTimeoutMs: 5_000 });

      client.emit('ready');
      stream.emit('close', 0);
      stream.emit('close', 1);

      await expect(promise).resolves.toEqual({ stdout: '', stderr: '', code: 0 });
      expect(client.end).toHaveBeenCalledTimes(1);
    });
  });

  describe('host key pinning (trust on first use)', () => {
    const flush = async () => {
      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }
    };
    const store = { getPinnedFingerprint: jest.fn(), pinFingerprint: jest.fn() };
    const connectConfig = (client: FakeClient) =>
      client.connect.mock.calls[0][0] as unknown as { hostVerifier?: (key: Buffer) => boolean };

    it('does not verify host keys without a subscription item', () => {
      const client = new FakeClient();

      MockClient.mockImplementation(() => client);
      service.setHostKeyStore(store);
      void service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true');

      expect(connectConfig(client).hostVerifier).toBeUndefined();
    });

    it('pins the presented key on the first successful connection', async () => {
      const client = new FakeClient();
      const stream = new FakeStream();

      MockClient.mockImplementation(() => client);
      client.exec.mockImplementation((_command: string, cb: (err: Error | null, stream: FakeStream) => void) => {
        cb(null, stream);
      });
      store.getPinnedFingerprint.mockResolvedValue(null);
      store.pinFingerprint.mockResolvedValue(undefined);
      service.setHostKeyStore(store);

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true', { subscriptionItemId: 'item-1' });

      await flush();
      expect(connectConfig(client).hostVerifier?.(Buffer.from('host-key-1'))).toBe(true);
      client.emit('ready');
      stream.emit('close', 0);

      await expect(promise).resolves.toEqual({ stdout: '', stderr: '', code: 0 });
      expect(store.pinFingerprint).toHaveBeenCalledWith('item-1', sshHostKeyFingerprint(Buffer.from('host-key-1')));
    });

    it('refuses a server presenting another key than the pinned one', async () => {
      const client = new FakeClient();

      MockClient.mockImplementation(() => client);
      store.getPinnedFingerprint.mockResolvedValue(sshHostKeyFingerprint(Buffer.from('host-key-1')));
      service.setHostKeyStore(store);

      const promise = service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true', { subscriptionItemId: 'item-1' });

      await flush();
      expect(connectConfig(client).hostVerifier?.(Buffer.from('host-key-2'))).toBe(false);
      client.emit('error', new Error('Host denied (verification failed)'));

      await expect(promise).rejects.toBeInstanceOf(SshHostKeyMismatchError);
      // Add-ons know the error by its name.
      await expect(promise).rejects.toMatchObject({ name: SSH_HOST_KEY_MISMATCH_ERROR });
      expect(store.pinFingerprint).not.toHaveBeenCalled();
    });

    it('accepts the pinned key', async () => {
      const client = new FakeClient();

      MockClient.mockImplementation(() => client);
      store.getPinnedFingerprint.mockResolvedValue(sshHostKeyFingerprint(Buffer.from('host-key-1')));
      service.setHostKeyStore(store);
      void service.exec('1.2.3.4', 22, 'root', 'PRIVATE', 'true', { subscriptionItemId: 'item-1' });

      await flush();
      expect(connectConfig(client).hostVerifier?.(Buffer.from('host-key-1'))).toBe(true);
    });

    it('formats OpenSSH-style SHA256 fingerprints', () => {
      expect(sshHostKeyFingerprint(Buffer.from('x'))).toMatch(/^SHA256:[A-Za-z0-9+/]+$/);
    });
  });
});
