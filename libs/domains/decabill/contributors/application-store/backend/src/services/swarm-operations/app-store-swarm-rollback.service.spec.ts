import { LostLeaseError } from '../../utils/lost-lease-error.utils';

import { AppStoreSwarmRollbackService } from './app-store-swarm-rollback.service';

describe('AppStoreSwarmRollbackService', () => {
  const setup = (state: object = { at: 'deployed' }, kind = 'update') => {
    const webNames = { applyNames: jest.fn() };
    const stacks = {
      ownStack: async () => ({ revision: 3 }),
      deployOnce: jest.fn(async () => 4),
      stackState: async () => state,
    };
    const progress = {
      enter: jest.fn(async (operation: { progress: object }, phase: string, change: object) =>
        Object.assign(operation.progress, { phase }, change),
      ),
      save: jest.fn(),
      wait: jest.fn(async () => 'wait'),
    };
    const work = {
      operation: { kind, progress: {}, asAdmin: false },
      installation: { version: '1.0.0', composeYaml: 'former', envFile: '', webServer: { itemId: 'a' } },
      context: {},
      log: [] as string[],
    };
    const rollback = new AppStoreSwarmRollbackService(
      { entryService: async () => ({ item: { id: 'a' } }) } as never,
      webNames as never,
      stacks as never,
      progress as never,
    );

    return {
      webNames,
      stacks,
      progress,
      work,
      rollback,
      giveUp: () => rollback.giveUp(work as never, 'timeout' as never, 'Too late.'),
    };
  };

  it('brings the version before back and says why', async () => {
    const { giveUp, progress, stacks, webNames, work } = setup();

    await expect(giveUp()).rejects.toMatchObject({
      code: 'rolled_back',
      message: 'The update failed and version 1.0.0 was restored. Reason: Too late.',
    });
    expect(webNames.applyNames).toHaveBeenCalled();
    expect(stacks.deployOnce).toHaveBeenCalledWith(work, { composeYaml: 'former', envFile: '' });
    expect(progress.enter.mock.calls[0][2]).toMatchObject({ failure: 'Too late.', base: 3 });
    expect(progress.save).toHaveBeenCalledWith(work.operation, { revision: 4 });
  });

  it('changes nothing for operations that are no update', async () => {
    const { giveUp, stacks } = setup(undefined, 'reconfigure');

    await expect(giveUp()).rejects.toMatchObject({ code: 'timeout', message: 'Too late.' });
    expect(stacks.deployOnce).not.toHaveBeenCalled();
  });

  it('goes on until Docker has the former stack', async () => {
    await expect(setup({ at: 'on_its_way' }).giveUp()).resolves.toBe('again');
    await expect(setup({ at: 'waiting', code: 'waiting_swarm' }).giveUp()).resolves.toBe('wait');
    await expect(setup({ at: 'failed', message: 'refused.' }).giveUp()).rejects.toMatchObject({
      code: 'rollback_failed',
    });
  });

  it('leaves the operation to the process that has it now', async () => {
    const { giveUp, stacks } = setup();

    stacks.deployOnce.mockRejectedValue(new LostLeaseError());
    await expect(giveUp()).rejects.toThrow(LostLeaseError);
    stacks.deployOnce.mockRejectedValue(new Error('down'));
    await expect(giveUp()).rejects.toMatchObject({ code: 'rollback_failed' });
  });
});
