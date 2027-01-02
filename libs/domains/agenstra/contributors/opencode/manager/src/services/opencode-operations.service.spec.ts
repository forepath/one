import { ConflictException } from '@nestjs/common';

import { OpenCodeOperationsService } from './opencode-operations.service';

describe('OpenCodeOperationsService', () => {
  const register = jest.fn();
  const service = new OpenCodeOperationsService({ register });

  afterEach(() => delete process.env['OPENCODE_AGENT_OPERATION_WAIT_MS']);

  it('shows its waiting line in the metrics', () => {
    expect(register).toHaveBeenCalledWith('opencode', expect.anything());
  });

  it('runs operations of one environment one after another and refuses those that wait too long', async () => {
    process.env['OPENCODE_AGENT_OPERATION_WAIT_MS'] = '1000';

    let release: () => void = () => undefined;
    const running = service.runSync('agent-1', async () => {
      await new Promise<void>((resolve) => (release = resolve));

      return { ok: true };
    });

    await expect(service.runAgentOperation('agent-2', async () => 'other')).resolves.toBe('other');
    await expect(service.runAgentOperation('agent-1', async () => 'late')).rejects.toBeInstanceOf(ConflictException);
    release();
    await expect(running).resolves.toEqual({ ok: true });
  });

  it('passes the errors of operations on', async () => {
    const fail = async (): Promise<never> => {
      throw new Error('broken');
    };

    await expect(service.runSync('agent-1', fail)).rejects.toThrow('broken');
    await expect(service.runAgentOperation('agent-1', fail)).rejects.toThrow('broken');
  });
});
