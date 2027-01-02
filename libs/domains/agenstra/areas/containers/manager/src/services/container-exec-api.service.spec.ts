import { ContainerExecApiService } from './container-exec-api.service';

describe('ContainerExecApiService', () => {
  const commands = { sendCommandToContainer: jest.fn().mockResolvedValue('out') };
  const streams = {
    startStreamingExec: jest.fn().mockResolvedValue({ stop: jest.fn() }),
    execCommandStream: jest.fn(async function* () {
      yield { stream: 'stdout' as const, chunk: 'a' };
    }),
    collectExecStdout: jest.fn().mockResolvedValue({ stdout: Buffer.from('a'), truncated: false, exitCode: 0 }),
  };
  const api = new ContainerExecApiService(commands as never, streams as never);

  it('runs commands without a check of the exit code unless asked', async () => {
    await expect(api.sendCommandToContainer('c1', ['ls'])).resolves.toBe('out');
    expect(commands.sendCommandToContainer).toHaveBeenCalledWith('c1', ['ls'], undefined, false, undefined);

    await api.sendCommandToContainer('c1', 'ls', 'input', true, { user: '0' });
    expect(commands.sendCommandToContainer).toHaveBeenLastCalledWith('c1', 'ls', 'input', true, { user: '0' });
  });

  it('passes on streams', async () => {
    const onLine = jest.fn();
    const options = { user: '1', maxBytes: 1, timeoutMs: 1 };
    const pieces: unknown[] = [];

    for await (const piece of api.execCommandStream('c1', 'ls', 'x')) pieces.push(piece);

    await api.startStreamingExec('c1', ['tail'], onLine);

    expect(pieces).toEqual([{ stream: 'stdout', chunk: 'a' }]);
    expect(streams.startStreamingExec).toHaveBeenCalledWith('c1', ['tail'], onLine);
    await expect(api.collectExecStdout('c1', ['ls'], options)).resolves.toMatchObject({ exitCode: 0 });
    expect(streams.collectExecStdout).toHaveBeenCalledWith('c1', ['ls'], options);
  });
});
