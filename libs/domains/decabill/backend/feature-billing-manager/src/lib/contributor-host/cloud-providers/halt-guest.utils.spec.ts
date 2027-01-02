import { haltGuest } from './halt-guest.utils';

describe('haltGuest', () => {
  const ssh = { waitUntilReachable: jest.fn(async () => undefined), exec: jest.fn() };

  it('cuts the power as root and accepts that the connection ends', async () => {
    ssh.exec.mockRejectedValueOnce(new Error('connection lost'));

    await expect(haltGuest(ssh, '1.2.3.4', 'key')).resolves.toBeUndefined();
    expect(ssh.exec).toHaveBeenCalledWith('1.2.3.4', 22, 'root', 'key', expect.stringContaining('sysrq-trigger'), {
      commandTimeoutMs: 15_000,
    });
  });

  it('reports a server that cannot be reached', async () => {
    ssh.exec.mockClear();
    ssh.waitUntilReachable.mockRejectedValueOnce(new Error('timed out'));

    await expect(haltGuest(ssh, '1.2.3.4', 'key')).rejects.toThrow('timed out');
    expect(ssh.exec).not.toHaveBeenCalled();
  });
});
