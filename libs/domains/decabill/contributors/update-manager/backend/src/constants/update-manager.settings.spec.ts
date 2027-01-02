import { UPDATE_MANAGER_SETTINGS } from './update-manager.settings';

describe('UPDATE_MANAGER_SETTINGS', () => {
  const { values } = UPDATE_MANAGER_SETTINGS;
  const before = { ...process.env };

  afterEach(() => {
    process.env = { ...before };
  });

  it('has the known defaults', () => {
    expect({ ...values }).toEqual({ checkIntervalMs: 21_600_000, checkConcurrency: 3, runRetentionDays: 90 });
  });

  it('keeps the values within their limits', () => {
    process.env.BILLING_UPDATE_MANAGER_CHECK_INTERVAL = '10';
    process.env.BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY = '999';
    process.env.BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS = '9999';
    expect({ ...values }).toEqual({ checkIntervalMs: 15_000, checkConcurrency: 64, runRetentionDays: 365 });

    process.env.BILLING_UPDATE_MANAGER_CHECK_INTERVAL = 'soon';
    process.env.BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY = '0';
    expect(values.checkIntervalMs).toBe(21_600_000);
    expect(values.checkConcurrency).toBe(3);
  });

  it('shows all settings on the page of the add-on, for each tenant', () => {
    expect(UPDATE_MANAGER_SETTINGS.definitions).toHaveLength(3);

    for (const definition of UPDATE_MANAGER_SETTINGS.definitions) {
      expect(definition).toMatchObject({ category: 'addons_update-manager', group: 'Updates', scope: 'tenant' });
    }
  });
});
