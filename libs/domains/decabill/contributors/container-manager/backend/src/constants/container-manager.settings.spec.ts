import { CONTAINER_MANAGER_SETTINGS } from './container-manager.settings';

describe('settings of Containers', () => {
  const KEYS = {
    interval: 'BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL',
    concurrency: 'BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY',
    retention: 'BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS',
  };
  const environment = { ...process.env };

  afterEach(() => {
    process.env = { ...environment };
  });

  it('keep their names', () => {
    expect(CONTAINER_MANAGER_SETTINGS.definitions.map(({ key }) => key)).toEqual(Object.values(KEYS));
  });

  it('have defaults, also for values that are no numbers', () => {
    const defaults = { collectIntervalMs: 60_000, collectConcurrency: 3, statsRetentionDays: 30 };

    for (const key of Object.values(KEYS)) delete process.env[key];

    expect({ ...CONTAINER_MANAGER_SETTINGS.values }).toEqual(defaults);

    for (const key of Object.values(KEYS)) process.env[key] = 'many';

    expect({ ...CONTAINER_MANAGER_SETTINGS.values }).toEqual(defaults);
  });

  it('stay inside their limits', () => {
    process.env[KEYS.interval] = '1000';
    process.env[KEYS.concurrency] = '50';
    process.env[KEYS.retention] = '9999';

    expect({ ...CONTAINER_MANAGER_SETTINGS.values }).toEqual({
      collectIntervalMs: 15_000,
      collectConcurrency: 16,
      statsRetentionDays: 365,
    });
  });
});
