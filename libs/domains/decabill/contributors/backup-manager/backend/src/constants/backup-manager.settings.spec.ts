import { BACKUP_SETTINGS } from './backup-manager.settings';

describe('settings of Backups', () => {
  const environment = { ...process.env };

  beforeEach(() => {
    for (const { key } of BACKUP_SETTINGS.definitions) delete process.env[key];
  });

  afterEach(() => {
    process.env = { ...environment };
  });

  it('declares every setting with a default', () => {
    const { definitions } = BACKUP_SETTINGS;

    expect(definitions.map(({ key, defaultValue }) => [key, defaultValue])).toEqual([
      ['BILLING_BACKUPS_INTERVAL', '30000'],
      ['BILLING_BACKUPS_CONCURRENCY', '5'],
      ['BILLING_BACKUPS_TIMEZONE', 'Europe/Berlin'],
      ['BILLING_BACKUPS_MAX_HOURS', '24'],
      ['BILLING_BACKUPS_HISTORY_DAYS', '90'],
      ['BILLING_BACKUPS_SAFETY_DAYS', '14'],
    ]);
    expect(definitions.filter(({ restartRequired }) => restartRequired).map(({ key }) => key)).toEqual([
      'BILLING_BACKUPS_INTERVAL',
    ]);
    expect({ ...BACKUP_SETTINGS.values }).toEqual({
      intervalMs: 30_000,
      concurrency: 5,
      timezone: 'Europe/Berlin',
      maxHours: 24,
      historyDays: 90,
      safetyDays: 14,
    });
  });

  it.each([
    ['BILLING_BACKUPS_INTERVAL', '1', 'intervalMs', 15_000],
    ['BILLING_BACKUPS_CONCURRENCY', '500', 'concurrency', 64],
    ['BILLING_BACKUPS_MAX_HOURS', 'x', 'maxHours', 24],
    ['BILLING_BACKUPS_HISTORY_DAYS', '3', 'historyDays', 7],
    ['BILLING_BACKUPS_SAFETY_DAYS', ' 30 ', 'safetyDays', 30],
    ['BILLING_BACKUPS_TIMEZONE', 'Mars/Base', 'timezone', 'Europe/Berlin'],
    ['BILLING_BACKUPS_TIMEZONE', 'America/Lima', 'timezone', 'America/Lima'],
  ] as const)('reads %s=%s', (key, value, name, expected) => {
    process.env[key] = value;

    expect(BACKUP_SETTINGS.values[name]).toBe(expected);
  });
});
