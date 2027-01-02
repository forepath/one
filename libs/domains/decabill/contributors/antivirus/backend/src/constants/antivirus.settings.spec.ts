import { ANTIVIRUS_SETTINGS } from './antivirus.settings';

describe('ANTIVIRUS_SETTINGS', () => {
  const { values } = ANTIVIRUS_SETTINGS;
  const before = { ...process.env };

  afterEach(() => {
    process.env = { ...before };
  });

  it('has the known defaults', () => {
    expect({ ...values }).toEqual({
      collectIntervalMs: 300_000,
      collectConcurrency: 3,
      scanRetentionDays: 90,
      databaseMirror: undefined,
    });
  });

  it('keeps the interval and the concurrency within their limits', () => {
    process.env.BILLING_ANTIVIRUS_COLLECT_INTERVAL = '10';
    process.env.BILLING_ANTIVIRUS_COLLECT_CONCURRENCY = '999';
    expect(values.collectIntervalMs).toBe(15_000);
    expect(values.collectConcurrency).toBe(64);

    process.env.BILLING_ANTIVIRUS_COLLECT_INTERVAL = 'soon';
    process.env.BILLING_ANTIVIRUS_COLLECT_CONCURRENCY = '0';
    expect(values.collectIntervalMs).toBe(300_000);
    expect(values.collectConcurrency).toBe(3);
  });

  it('shows all settings on the page of the add-on, for each tenant', () => {
    expect(ANTIVIRUS_SETTINGS.definitions).toHaveLength(4);

    for (const definition of ANTIVIRUS_SETTINGS.definitions) {
      expect(definition).toMatchObject({ category: 'addons_antivirus', group: 'Antivirus', scope: 'tenant' });
    }
  });
});
