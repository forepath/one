import { getMetadataArgsStorage } from 'typeorm';

import alertManager from './alert-manager.contributor';
import { ALERT_PAGES } from './constants/alert-pages.constants';

const TABLES = [
  'billing_alert_channels',
  'billing_alert_counters',
  'billing_alert_deliveries',
  'billing_alert_host_samples',
  'billing_alert_incidents',
  'billing_alert_preset_assignments',
  'billing_alert_presets',
  'billing_alert_rules',
];

describe('Alerts', () => {
  it('knows all its tables, each with the tenant', () => {
    const entities = alertManager.entities as unknown[];
    const storage = getMetadataArgsStorage();

    expect(
      storage.tables
        .filter(({ target }) => entities.includes(target))
        .map(({ name }) => name)
        .sort(),
    ).toEqual(TABLES);
    expect(
      storage.columns.filter(({ target, options }) => entities.includes(target) && options.name === 'tenant_id'),
    ).toHaveLength(TABLES.length);
  });

  it('keeps the names of its jobs', () => {
    expect(alertManager.jobs?.map(({ key }) => key)).toEqual([
      'alert-evaluation',
      'alert-host-samples',
      'alert-maintenance',
    ]);
    expect(alertManager.jobs?.map(({ intervalMs }) => intervalMs?.())).toEqual([50_000, 290_000, 300_000]);
    expect(alertManager.queueJobs?.map(({ name, queue }) => [name, queue])).toEqual([['alert-delivery', 'alerts']]);
  });

  it('has the same pages for customers and staff', () => {
    expect(ALERT_PAGES.map(({ area, id }) => `${area}:${id}`)).toEqual([
      'customer:alert-channels',
      'customer:alert-presets',
      'admin:alert-channels',
      'admin:alert-presets',
    ]);
  });
});
