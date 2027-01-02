import { BackupHostService } from './backup-host.service';

describe('BackupHostService', () => {
  const item = { id: 'item-1', sshPrivateKey: 'key', serverInfoSnapshot: { publicIp: '192.0.2.1' } } as never;

  function build(agent: boolean) {
    const nodeExecution = { usesAgent: jest.fn(async () => agent), exec: jest.fn(async () => ({ code: 0 })) };

    return { nodeExecution, host: new BackupHostService(nodeExecution as never) };
  }

  it('prefers the agent, and marks input as secret', async () => {
    const { host, nodeExecution } = build(true);

    await host.run(item, 'true', { input: 'A=1\n' });

    expect(nodeExecution.exec).toHaveBeenCalledWith(item, 'true', {
      purpose: 'backup-manager',
      timeoutMs: 60_000,
      input: 'A=1\n',
      sensitive: true,
    });
  });

  it('takes SSH without an agent, and refuses without address or key', async () => {
    const { host, nodeExecution } = build(false);

    await host.run(item, 'true');
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      item,
      'true',
      expect.objectContaining({ sshHost: '192.0.2.1', waitForSshMs: 30_000 }),
    );

    await expect(host.run({ id: 'item-1' } as never, 'true')).rejects.toMatchObject({
      response: { code: 'server_unreachable' },
    });
    await expect(host.canReach(item)).resolves.toBe(true);
    await expect(host.canReach({ id: 'item-1' } as never)).resolves.toBe(false);
  });
});
