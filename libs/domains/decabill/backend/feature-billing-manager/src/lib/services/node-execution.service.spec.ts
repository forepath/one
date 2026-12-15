import { execFileSync } from 'node:child_process';

import {
  HEREDOC_STDIN_DELIMITER,
  NodeExecutionService,
  NodeUnreachableError,
  snapshotPublicIp,
  withHeredocStdin,
} from './node-execution.service';

function setup(online: boolean | 'throws') {
  const ssh = {
    waitUntilReachable: jest.fn(async () => undefined),
    exec: jest.fn(async () => ({ stdout: 'ssh-out', stderr: '', code: 0 })),
  };
  const transport = {
    isOnline: jest.fn(async () => {
      if (online === 'throws') throw new Error('db down');

      return online;
    }),
    exec: jest.fn(async () => ({ stdout: 'agent-out', stderr: '', code: 0 })),
  };
  const service = new NodeExecutionService(ssh as never);

  service.setAgentTransport(transport);

  return { service, ssh, transport };
}

const item = { id: 'item-1', sshPrivateKey: 'KEY', serverInfoSnapshot: { publicIp: ' 192.0.2.10 ' } };

describe('NodeExecutionService', () => {
  it('uses the agent when it is online', async () => {
    const t = setup(true);
    const result = await t.service.exec(item, 'docker ps', { purpose: 'container-manager', timeoutMs: 1000 });

    expect(result).toEqual({ stdout: 'agent-out', stderr: '', code: 0, transport: 'agent' });
    expect(t.transport.exec).toHaveBeenCalledWith(
      'item-1',
      'docker ps',
      expect.objectContaining({ purpose: 'container-manager' }),
    );
    expect(t.ssh.exec).not.toHaveBeenCalled();
  });

  it('falls back to SSH exactly as before (snapshot IP, root, item id for host key pinning)', async () => {
    const t = setup(false);
    const result = await t.service.exec(item, 'docker ps', { purpose: 'x', timeoutMs: 1000, waitForSshMs: 5000 });

    expect(result.transport).toBe('ssh');
    expect(t.ssh.waitUntilReachable).toHaveBeenCalledWith('192.0.2.10', 22, { timeoutMs: 5000 });
    expect(t.ssh.exec).toHaveBeenCalledWith('192.0.2.10', 22, 'root', 'KEY', 'docker ps', {
      commandTimeoutMs: 1000,
      subscriptionItemId: 'item-1',
    });
  });

  it('passes input to SSH stdin and binds it with a heredoc for the agent (no stdin in the agent protocol)', async () => {
    const ssh = setup(false);

    await ssh.service.exec(item, 'cat', { purpose: 'x', input: 'QUJD\n' });
    expect(ssh.ssh.exec).toHaveBeenCalledWith('192.0.2.10', 22, 'root', 'KEY', 'cat', {
      commandTimeoutMs: undefined,
      subscriptionItemId: 'item-1',
      input: 'QUJD\n',
    });

    const agent = setup(true);

    await agent.service.exec(item, 'cat', { purpose: 'x', input: 'QUJD\n' });
    expect(agent.transport.exec).toHaveBeenCalledWith(
      'item-1',
      `exec 0<<'${HEREDOC_STDIN_DELIMITER}'\nQUJD\n${HEREDOC_STDIN_DELIMITER}\ncat`,
      expect.not.objectContaining({ input: expect.anything() }),
    );
    await expect(agent.service.exec(item, '#!/bin/sh', { purpose: 'x', script: true, input: 'x' })).rejects.toThrow(
      'only supported for command mode',
    );
  });

  it('heredoc stdin reaches the command unexpanded and refuses the delimiter', () => {
    const input = "line '$(touch /tmp/never)' `id` $HOME\\\nsecond\n";
    const out = execFileSync(
      'bash',
      ['-c', withHeredocStdin('IFS= read -r A; IFS= read -r B; printf "%s|%s" "$A" "$B"', input)],
      {
        encoding: 'utf8',
      },
    );

    expect(out).toBe("line '$(touch /tmp/never)' `id` $HOME\\|second");
    expect(withHeredocStdin('cat', 'x')).toContain(`\nx\n${HEREDOC_STDIN_DELIMITER}\n`);
    expect(() => withHeredocStdin('cat', `a\n${HEREDOC_STDIN_DELIMITER}\nb`)).toThrow('delimiter');
  });

  it('skips the reachability wait when not asked for and prefers an explicit host', async () => {
    const t = setup(false);

    await t.service.exec(item, 'true', { purpose: 'x', sshHost: '198.51.100.1' });
    expect(t.ssh.waitUntilReachable).not.toHaveBeenCalled();
    expect(t.ssh.exec).toHaveBeenCalledWith('198.51.100.1', 22, 'root', 'KEY', 'true', expect.anything());
  });

  it('falls back to SSH when the agent status cannot be read', async () => {
    const t = setup('throws');

    expect((await t.service.exec(item, 'true', { purpose: 'x' })).transport).toBe('ssh');
  });

  it('reports unreachable nodes (no agent, no SSH)', async () => {
    const t = setup(false);

    await expect(t.service.exec({ id: 'item-2' }, 'true', { purpose: 'x' })).rejects.toBeInstanceOf(
      NodeUnreachableError,
    );
    expect(await t.service.canExecute({ id: 'item-2' })).toBe(false);
    expect(await t.service.transportFor(item)).toBe('ssh');
  });

  it('works without a registered transport (SSH only)', async () => {
    const ssh = { waitUntilReachable: jest.fn(), exec: jest.fn(async () => ({ stdout: '', stderr: '', code: 0 })) };
    const service = new NodeExecutionService(ssh as never);

    expect((await service.exec(item, 'true', { purpose: 'x' })).transport).toBe('ssh');
  });

  it('reads the public IP from the snapshot', () => {
    expect(snapshotPublicIp({ serverInfoSnapshot: { publicIp: '' } })).toBeUndefined();
    expect(snapshotPublicIp({ serverInfoSnapshot: null })).toBeUndefined();
  });
});
