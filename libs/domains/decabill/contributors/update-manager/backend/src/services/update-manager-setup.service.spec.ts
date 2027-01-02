import { ITEM, makeRun, OWNER, RUN, SUB, UpdateManagerTestServices } from '../testing/update-manager-services.testing';

async function flush(rounds = 20): Promise<void> {
  for (let round = 0; round < rounds; round++) await new Promise((resolve) => setImmediate(resolve));
}

describe('UpdateManagerSetupService', () => {
  it('installs the tooling in the background on activation with the live catalog default', async () => {
    const { setup, nodeExecution, runsRepository, addonsRepository } = new UpdateManagerTestServices();

    expect(setup.startInstall({ subscriptionId: SUB, itemId: ITEM, addonId: 'addon-live' })).toBe(true);
    expect(setup.startInstall({ subscriptionId: SUB, itemId: ITEM })).toBe(false);

    for (let tick = 0; tick < 5; tick++) await new Promise((resolve) => setImmediate(resolve));

    expect(addonsRepository.findById).toHaveBeenCalledWith('addon-live');
    expect(runsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'install-tooling', option: 'all', actorUserId: null }),
    );
    expect(nodeExecution.exec).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ purpose: 'update-manager-setup', waitForSshMs: 600_000 }),
    );
  });

  it('uses the automatic updates of the order and admin-only flags of the live catalog add-on', async () => {
    const { service, setup, runsRepository, addonsRepository, subscriptionAddonsRepository } =
      new UpdateManagerTestServices();

    // Row snapshot says "all", the live catalog add-on of the row says "off".
    await service.installTooling(SUB, ITEM, { userId: OWNER });
    expect(runsRepository.create).toHaveBeenLastCalledWith(expect.objectContaining({ option: 'all' }));

    const [row] = await subscriptionAddonsRepository.findActiveBySubscriptionId();

    subscriptionAddonsRepository.findActiveBySubscriptionId.mockResolvedValue([
      { ...row, configSnapshot: { UPDATES_DEFAULT_AUTOMATIC: 'rm -rf' } },
    ]);
    await service.installTooling(SUB, ITEM, { userId: OWNER });
    expect(runsRepository.create).toHaveBeenLastCalledWith(expect.objectContaining({ option: 'off' }));

    addonsRepository.findById.mockResolvedValueOnce({
      configDefaultValues: { UPDATES_UNINSTALL_ON_DEACTIVATION: 'YES' },
    });
    await expect(setup.isUninstallOnDeactivation('addon-live')).resolves.toBe(true);
    addonsRepository.findById.mockResolvedValueOnce({ configDefaultValues: {} });
    await expect(setup.isUninstallOnDeactivation('addon-live')).resolves.toBe(false);
    await expect(setup.isUninstallOnDeactivation(undefined)).resolves.toBe(false);
  });

  it('waits for a running task (e.g. the tooling install) and then removes the tooling', async () => {
    const { setup, runsRepository, nodeExecution } = new UpdateManagerTestServices();
    const install = makeRun({ action: 'install-tooling', actorUserId: null });

    // Running on the first two looks (and the host still reports it running), then finished.
    runsRepository.findRunningForItem
      .mockResolvedValueOnce(install)
      .mockResolvedValueOnce(install)
      .mockResolvedValueOnce(install)
      .mockResolvedValue(null);
    nodeExecution.exec.mockImplementation(async (_item: unknown, command: string) =>
      command.includes('@@run')
        ? { code: 0, stdout: `@@run ${RUN} running -\n\n`, stderr: '', transport: 'ssh' }
        : { code: 0, stdout: 'DECABILL_RUN_STARTED\n', stderr: '', transport: 'ssh' },
    );

    setup.startUninstall({ subscriptionId: SUB, itemId: ITEM }, { pollMs: 1, maxWaitMs: 60_000 });
    await new Promise((resolve) => setTimeout(resolve, 30));
    await flush();

    expect(runsRepository.create).toHaveBeenCalledTimes(1);
    expect(runsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'uninstall-tooling', actorUserId: null }),
    );
  });

  it('does not start a second removal while one already runs', async () => {
    const { setup, runsRepository } = new UpdateManagerTestServices();

    runsRepository.findRunningForItem.mockResolvedValue(makeRun({ action: 'uninstall-tooling' }));

    setup.startUninstall({ subscriptionId: SUB, itemId: ITEM }, { pollMs: 1, maxWaitMs: 60_000 });
    await flush();

    expect(runsRepository.create).not.toHaveBeenCalled();
  });

  it('gives up after the maximum wait without starting the removal', async () => {
    const { setup, runsRepository } = new UpdateManagerTestServices();
    const warn = jest.spyOn((setup as unknown as { logger: { warn: () => void } }).logger, 'warn').mockImplementation();

    runsRepository.findRunningForItem.mockResolvedValue(makeRun({ action: 'upgrade' }));

    setup.startUninstall({ subscriptionId: SUB, itemId: ITEM }, { pollMs: 1, maxWaitMs: 0 });
    await flush();

    expect(runsRepository.create).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('gave up'));
  });
});
