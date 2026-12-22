import { runWithTenantId } from '@forepath/shared/backend';

import { NodeActionsService } from './node-actions.service';
import { NodeAgentBusService } from './node-agent-bus.service';
import { NodeAgentTransportService } from './node-agent-transport.service';

const ACTION_ID = '33333333-2222-4333-8444-555555555555';

function agent(overrides: Record<string, unknown> = {}) {
  return { id: 'agent-1', status: 'enrolled', connected: true, lastSeenAt: new Date(), ...overrides };
}

describe('NodeAgentTransportService', () => {
  const execution = { setAgentTransport: jest.fn() };

  it('registers itself with the execution layer', () => {
    const service = new NodeAgentTransportService(execution as never, {} as never, {} as never);

    service.onModuleInit();
    expect(execution.setAgentTransport).toHaveBeenCalledWith(service);
    service.onModuleDestroy();
    expect(execution.setAgentTransport).toHaveBeenLastCalledWith(null);
  });

  it('is online only when enrolled, connected and recently seen', async () => {
    const find = jest.fn();
    const service = new NodeAgentTransportService(execution as never, { findForItem: find } as never, {} as never);

    find.mockResolvedValueOnce(agent());
    expect(await service.isOnline('i')).toBe(true);
    find.mockResolvedValueOnce(agent({ connected: false }));
    expect(await service.isOnline('i')).toBe(false);
    find.mockResolvedValueOnce(agent({ lastSeenAt: new Date(Date.now() - 600_000) }));
    expect(await service.isOnline('i')).toBe(false);
    find.mockResolvedValueOnce(agent({ status: 'revoked' }));
    expect(await service.isOnline('i')).toBe(false);
    find.mockResolvedValueOnce(null);
    expect(await service.isOnline('i')).toBe(false);
  });

  it('runs sensitive commands interactively and purges their payload once the wait ends', async () => {
    const actions = {
      enqueueExec: jest.fn(async () => ({ id: ACTION_ID })),
      waitForOutcome: jest.fn(async () => ({
        status: 'succeeded',
        exitCode: 0,
        stdout: '',
        stderr: '',
        truncated: false,
      })),
      purgePayload: jest.fn(async () => undefined),
    };
    const service = new NodeAgentTransportService(
      execution as never,
      { findForItem: async () => agent() } as never,
      actions as never,
    );

    await service.exec('item-1', 'secret', { purpose: 'network-manager', mode: 'durable', sensitive: true });

    expect(actions.enqueueExec).toHaveBeenCalledWith(expect.objectContaining({ mode: 'interactive' }));
    expect(actions.purgePayload).toHaveBeenCalledWith(ACTION_ID);

    actions.waitForOutcome.mockRejectedValueOnce(new Error('gone'));
    await expect(service.exec('item-1', 'secret', { purpose: 'network-manager', sensitive: true })).rejects.toThrow(
      'gone',
    );
    expect(actions.purgePayload).toHaveBeenCalledTimes(2);

    await service.exec('item-1', 'plain', { purpose: 'network-manager' });
    expect(actions.purgePayload).toHaveBeenCalledTimes(2);
  });

  it('queues the command and maps the outcome like an SSH result', async () => {
    const actions = {
      enqueueExec: jest.fn(async () => ({ id: ACTION_ID })),
      waitForOutcome: jest.fn(async () => ({
        status: 'failed',
        exitCode: 3,
        stdout: 'o',
        stderr: 'e',
        truncated: false,
      })),
    };
    const service = new NodeAgentTransportService(
      execution as never,
      { findForItem: async () => agent() } as never,
      actions as never,
    );

    expect(
      await service.exec('item-1', 'false', {
        purpose: 'addon-provision',
        mode: 'durable',
        script: true,
        timeoutMs: 1000,
      }),
    ).toEqual({
      stdout: 'o',
      stderr: 'e',
      code: 3,
      truncated: false,
    });
    expect(actions.enqueueExec).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeAgentId: 'agent-1',
        mode: 'durable',
        scriptMode: 'file',
        purpose: 'addon-provision',
        timeoutMs: 1000,
      }),
    );
  });

  it('throws when the action did not run to an exit code', async () => {
    const outcomes = [
      { status: 'timed_out', exitCode: null, stdout: '', stderr: '', truncated: false, error: 'late' },
      { status: 'failed', exitCode: null, stdout: '', stderr: '', truncated: false, error: 'spawn failed' },
    ];

    for (const outcome of outcomes) {
      const actions = { enqueueExec: async () => ({ id: ACTION_ID }), waitForOutcome: async () => outcome };
      const service = new NodeAgentTransportService(
        execution as never,
        { findForItem: async () => agent() } as never,
        actions as never,
      );

      await expect(service.exec('item-1', 'x', { purpose: 'p' })).rejects.toThrow();
    }
  });
});

describe('NodeActionsService.waitForOutcome', () => {
  beforeEach(() => {
    process.env['VALKEY_CACHE_ENABLED'] = 'false';
    process.env['REDIS_CACHE_ENABLED'] = 'false';
  });

  afterEach(() => {
    delete process.env['VALKEY_CACHE_ENABLED'];
    delete process.env['REDIS_CACHE_ENABLED'];
  });

  it('wakes up on the result event', async () => {
    const bus = new NodeAgentBusService();
    let status = 'dispatched';
    const repo = {
      findById: jest.fn(async () => ({
        id: ACTION_ID,
        mode: 'interactive',
        status,
        exitCode: 0,
        output: JSON.stringify({ stdout: 'ok' }),
      })),
      transition: jest.fn(),
    };
    const service = new NodeActionsService(repo as never, bus);
    const started = Date.now();
    const waiting = runWithTenantId('default', () => service.waitForOutcome(ACTION_ID, 30_000));

    await new Promise((resolve) => setTimeout(resolve, 50));
    status = 'succeeded';
    bus.publishResult({ tenantId: 'default', actionId: ACTION_ID });

    await expect(waiting).resolves.toMatchObject({ status: 'succeeded', exitCode: 0, stdout: 'ok' });
    expect(Date.now() - started).toBeLessThan(1_500);
  });

  it('cancels interactive actions nobody picked up in time', async () => {
    const repo = {
      findById: jest.fn(async () => ({ id: ACTION_ID, mode: 'interactive', status: 'queued' })),
      transition: jest.fn(async () => true),
    };
    const service = new NodeActionsService(repo as never, new NodeAgentBusService());
    const outcome = await runWithTenantId('default', () => service.waitForOutcome(ACTION_ID, 10));

    expect(outcome.error).toMatch(/Timed out/);
    expect(repo.transition).toHaveBeenCalledWith(
      ACTION_ID,
      ['queued'],
      expect.objectContaining({ status: 'canceled', payload: null }),
    );
  });

  it('clamps timeouts and announces new actions on the bus', async () => {
    const bus = new NodeAgentBusService();
    const dispatched: unknown[] = [];

    bus.onDispatch((event) => dispatched.push(event));
    const repo = { create: jest.fn(async (data: Record<string, unknown>) => ({ id: ACTION_ID, ...data })) };
    const service = new NodeActionsService(repo as never, bus);

    await runWithTenantId('t1', () =>
      service.enqueueExec({
        nodeAgentId: 'a',
        subscriptionItemId: 'i',
        purpose: 'p',
        mode: 'interactive',
        timeoutMs: 999_999_999,
        script: 'x',
        scriptMode: 'command',
      }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ timeoutMs: 7_200_000 }));
    expect(dispatched).toEqual([{ tenantId: 't1', nodeAgentId: 'a', actionId: ACTION_ID }]);
  });
});
