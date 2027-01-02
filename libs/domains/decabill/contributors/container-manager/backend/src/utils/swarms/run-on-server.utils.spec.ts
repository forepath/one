import { UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';

import { runOnServer } from './run-on-server.utils';

describe('run-on-server.utils', () => {
  const servers = { run: jest.fn() };
  const server = { name: 'a' } as never;

  it('passes the command and its answer on', async () => {
    const answer = { code: 0, stdout: 'ok', stderr: '' };

    servers.run.mockResolvedValueOnce(answer);

    await expect(runOnServer(servers as never, server, 'true', { input: 'x' })).resolves.toBe(answer);
    expect(servers.run).toHaveBeenCalledWith(server, 'true', { input: 'x' });
  });

  it('takes an unreachable server for a command that failed', async () => {
    servers.run.mockRejectedValueOnce(new Error('timed out'));

    await expect(runOnServer(servers as never, server, 'true')).resolves.toMatchObject({
      code: UNREACHABLE_EXIT_CODE,
      stdout: '',
    });
  });
});
