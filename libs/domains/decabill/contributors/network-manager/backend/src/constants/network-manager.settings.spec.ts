import { NETWORK_MANAGER_SETTINGS } from './network-manager.settings';

describe('settings of Network', () => {
  const KEYS = {
    interval: 'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
    concurrency: 'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
    retention: 'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
  };
  const environment = { ...process.env };

  afterEach(() => {
    process.env = { ...environment };
  });

  it('keep their names', () => {
    expect(NETWORK_MANAGER_SETTINGS.definitions.map(({ key }) => key)).toEqual(Object.values(KEYS));
  });

  it('have defaults, also for values that are no numbers', () => {
    const defaults = { collectIntervalMs: 900_000, collectConcurrency: 3, changeRetentionDays: 90 };

    for (const key of Object.values(KEYS)) delete process.env[key];

    expect({ ...NETWORK_MANAGER_SETTINGS.values }).toEqual(defaults);

    for (const key of Object.values(KEYS)) process.env[key] = 'many';

    expect({ ...NETWORK_MANAGER_SETTINGS.values }).toEqual(defaults);
  });

  it('stay inside their limits', () => {
    process.env[KEYS.interval] = '1000';
    process.env[KEYS.concurrency] = '50';
    process.env[KEYS.retention] = '9999';

    expect({ ...NETWORK_MANAGER_SETTINGS.values }).toEqual({
      collectIntervalMs: 15_000,
      collectConcurrency: 16,
      changeRetentionDays: 3650,
    });
  });
});
