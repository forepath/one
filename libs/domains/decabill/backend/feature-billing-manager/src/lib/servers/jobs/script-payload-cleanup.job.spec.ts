import { scriptPayloadCleanupJob, ScriptPayloadCleanupRunner } from './script-payload-cleanup.job';

describe('scriptPayloadCleanupJob', () => {
  it('keeps the names and times that are stored in the queue', () => {
    expect(scriptPayloadCleanupJob).toMatchObject({
      name: 'script-payload-cleanup',
      unitName: 'script-payload-cleanup.coordinator',
      queue: 'maintenance',
      schedule: { every: '5m', setting: 'SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL' },
    });
  });

  it('wipes expired payloads', async () => {
    const delivery = { wipeExpired: jest.fn().mockResolvedValue(2) };

    await new ScriptPayloadCleanupRunner(delivery as never).run();

    expect(delivery.wipeExpired).toHaveBeenCalledTimes(1);
  });
});
