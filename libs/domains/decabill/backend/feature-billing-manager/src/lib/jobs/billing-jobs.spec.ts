// archiver ships ESM only; the jobs load the services that use it.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { findHiddenFieldsInId, JobRegistry, resolveSchedule, scheduledJobOf } from '@forepath/shared/backend';

import { BILLING_LEGACY_QUEUES, BILLING_QUEUES, BILLING_RETIRED_SCHEDULES } from '../queue/billing-queue.constants';

import { BILLING_JOBS } from './billing-jobs';

/** What the single queue of the previous release knew: queue now, finder, schedule. */
const PREVIOUS: Record<string, { queue: string; schedule?: number | string; finder: boolean; unit?: false }> = {
  'subscription-billing': { queue: 'billing', schedule: 60_000, finder: true },
  'subscription-expiration': { queue: 'services', schedule: 60_000, finder: true },
  'subscription-withdrawal': { queue: 'services', schedule: 60_000, finder: true },
  'subscription-instant-cancel': { queue: 'services', schedule: 60_000, finder: true },
  'subscription-provisioning': { queue: 'services', schedule: 30_000, finder: true },
  'subscription-config-change': { queue: 'services', schedule: 30_000, finder: true },
  'subscription-item-update': { queue: 'services', schedule: 86_400_000, finder: true },
  'backorder-retry': { queue: 'services', schedule: 60_000, finder: true },
  'article-order-backorder': { queue: 'services', schedule: 300_000, finder: true },
  'offer-fulfillment': { queue: 'services', schedule: 60_000, finder: true },
  'server-teardown-retry': { queue: 'services', schedule: 60_000, finder: true },
  'invoice-overdue': { queue: 'billing', schedule: 86_400_000, finder: true },
  dunning: { queue: 'billing', schedule: 3_600_000, finder: true },
  'open-position-invoice': { queue: 'billing', schedule: 86_400_000, finder: true },
  'offer-invoice-release': { queue: 'billing', schedule: 300_000, finder: true },
  'price-recalc': { queue: 'billing', schedule: '0 0 * * *', finder: true },
  'admin-bill-now': { queue: 'billing', finder: true },
  'plan-price-migrate': { queue: 'billing', finder: false },
  'invoice-auto-payment': { queue: 'payments', schedule: 60_000, finder: true },
  'accounting-processor-sync': { queue: 'payments', schedule: '15 * * * *', finder: true },
  'renewal-reminder': { queue: 'deadlines', schedule: 3_600_000, finder: true },
  'offer-expiration': { queue: 'deadlines', schedule: 3_600_000, finder: true },
  'document-reminders': { queue: 'deadlines', schedule: 3_600_000, finder: true },
  'document-expiration': { queue: 'deadlines', schedule: 900_000, finder: true },
  'vehicle-reminders': { queue: 'deadlines', schedule: '15 6 * * *', finder: true },
  spooler: { queue: 'output', schedule: 60_000, finder: true },
  'document-completion': { queue: 'output', schedule: 300_000, finder: true },
  'datev-export': { queue: 'output', schedule: '0 0 1 * *', finder: true },
  'cost-center-catch-up': { queue: 'accounting', schedule: 300_000, finder: true },
  'cost-center-allocation': { queue: 'accounting', schedule: '30 3 5 * *', finder: true },
  'vat-id-validation': { queue: 'accounting', finder: false },
  'meter-collect': { queue: 'metering', schedule: 60_000, finder: true },
  'addon-metrics-collect': { queue: 'metering', schedule: 300_000, finder: true },
  'contributor-collect': { queue: 'contributors', schedule: 30_000, finder: true },
  'search-index-sync': { queue: 'maintenance', finder: false },
  'search-reindex': { queue: 'maintenance', schedule: 900_000, finder: true },
  'stored-files.backfill': { queue: 'maintenance', schedule: 300_000, finder: true },
  'alert-delivery': { queue: 'alerts', finder: false },
};
/** Jobs that do their work under the name of the schedule. */
const DIRECT: Record<string, { queue: string; schedule?: number | string }> = {
  'node-agent-maintenance.coordinator': { queue: 'services', schedule: 60_000 },
  'script-payload-cleanup.coordinator': { queue: 'maintenance', schedule: 300_000 },
  'webhook-delivery-retention.coordinator': { queue: 'maintenance', schedule: 3_600_000 },
  'accounting-catch-up.coordinator': { queue: 'accounting', schedule: 900_000 },
  'accounting-fx-rates.coordinator': { queue: 'accounting', schedule: '30 16 * * 1-5' },
  'update-check': { queue: 'maintenance', schedule: '0 0 * * *' },
  'email-deliver': { queue: 'emails' },
  'webhook-deliver': { queue: 'webhooks' },
};
const ADDED = ['addon-metrics-retention', 'queue-history-cleanup'];

describe('billing jobs', () => {
  const env = { ...process.env };
  const registry = new JobRegistry(BILLING_QUEUES, BILLING_JOBS);

  beforeEach(() => {
    process.env = { BILLING_ACCOUNTING_ENABLED: 'true' };
  });

  afterAll(() => {
    process.env = env;
  });

  it('shows nothing in the id of a job that the job does not name as visible', () => {
    const hidden = BILLING_JOBS.map((job) => ({ job: job.name, fields: findHiddenFieldsInId(job) }));

    expect(hidden.filter(({ fields }) => fields.length > 0)).toEqual([]);
  });

  it('still knows every job of the previous release, and only once', () => {
    const expected = [
      ...Object.entries(PREVIOUS).flatMap(([name, { finder }]) => [
        `${name}.unit`,
        ...(finder ? [`${name}.coordinator`] : []),
      ]),
      ...Object.keys(DIRECT),
    ];
    const names = registry.names();

    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((name) => !ADDED.some((added) => name.startsWith(added))).sort()).toEqual(expected.sort());
  });

  it('puts each job into its queue and keeps the schedules', () => {
    for (const definition of BILLING_JOBS) {
      if (ADDED.includes(definition.name)) continue;

      const expected = PREVIOUS[definition.name] ?? DIRECT[definition.unitName];

      expect([definition.name, definition.queue]).toEqual([definition.name, expected.queue]);

      const schedule = definition.schedule && resolveSchedule(definition.schedule);
      const time = schedule && ('pattern' in schedule ? schedule.pattern : schedule.everyMs);

      expect([definition.name, time]).toEqual([definition.name, expected.schedule]);

      if (schedule && 'pattern' in schedule) expect(schedule.tz).toBe('Europe/Berlin');

      if (definition.schedule && PREVIOUS[definition.name]) {
        expect(scheduledJobOf(definition)).toEqual({ queue: 'schedule', jobName: `${definition.name}.coordinator` });
      }
    }
  });

  it.each([
    ['BILLING_DATEV_EXPORT_ENABLED', 'datev-export'],
    ['BILLING_PRICE_RECALC_ENABLED', 'price-recalc'],
    ['BILLING_METER_COLLECT_ENABLED', 'meter-collect'],
    ['BILLING_CONTRIBUTOR_COLLECT_ENABLED', 'contributor-collect'],
    ['BILLING_ACCOUNTING_ENABLED', 'accounting-catch-up'],
    ['BILLING_ACCOUNTING_ENABLED', 'accounting-processor-sync'],
  ])('%s=false switches off %s', (setting, name) => {
    const schedule = BILLING_JOBS.find((job) => job.name === name)?.schedule;

    expect(schedule && resolveSchedule(schedule)).toBeDefined();
    process.env[setting] = 'false';
    expect(schedule && resolveSchedule(schedule)).toBeUndefined();
  });

  it('lets "Bill now" go ahead of the prices, and a changed record ahead of a full reindex', () => {
    const job = (name: string) => BILLING_JOBS.find((definition) => definition.name === name);

    // BullMQ takes jobs without a priority first.
    expect(job('admin-bill-now')?.priority).toBeUndefined();
    expect(job('admin-bill-now')?.coordinatorQueue).toBe('billing');
    expect(job('price-recalc')?.priority).toBeGreaterThan(0);
    expect(job('search-index-sync')?.priority).toBeUndefined();
    expect(job('search-reindex')?.priority).toBeGreaterThan(0);
  });

  it('never charges the same customer or changes the same subscription twice at once', () => {
    const lock = (name: string, payload: object) =>
      BILLING_JOBS.find((definition) => definition.name === name)?.lock?.(payload);

    expect(lock('admin-bill-now', { userId: 'u' })).toBe(lock('open-position-invoice', { userId: 'u' }));
    expect(lock('dunning', { invoiceId: 'i' })).toBe(lock('invoice-auto-payment', { invoiceRefId: 'i' }));

    const subscription = { subscriptionId: 's' };

    for (const name of ['subscription-expiration', 'subscription-withdrawal', 'subscription-instant-cancel']) {
      expect(lock(name, subscription)).toBe(lock('subscription-billing', subscription));
    }
  });

  it('refreshes the settings before work at a cloud provider only', () => {
    expect(
      BILLING_JOBS.filter(({ freshSettings }) => freshSettings)
        .map(({ name }) => name)
        .sort(),
    ).toEqual([
      'backorder-retry',
      'price-recalc',
      'server-teardown-retry',
      'subscription-config-change',
      'subscription-expiration',
      'subscription-instant-cancel',
      'subscription-provisioning',
      'subscription-withdrawal',
    ]);
  });

  it('shows administrators no payload with personal data', () => {
    const personal = /mail|name|user(?!Id)|vat|message|document$|token|secret/i;

    for (const { name, visible = [] } of BILLING_JOBS) {
      expect([name, visible.filter((field) => personal.test(field))]).toEqual([name, []]);
    }
  });

  it('empties the queues of the previous release and stops the renamed schedule', () => {
    expect(BILLING_LEGACY_QUEUES.map(({ name }) => name)).toEqual([
      'billing',
      'billing-contributors',
      'billing-alerts',
    ]);
    expect(BILLING_RETIRED_SCHEDULES).toEqual([
      { name: 'cloud-init-payload-cleanup.coordinator', scheduleId: 'coordinator.cloud-init-payload-cleanup' },
    ]);
  });

  it('can build every finder and runner, whatever is imported first', () => {
    for (const type of BILLING_JOBS.flatMap(({ find, run }) => (find ? [find, run] : [run]))) {
      const needed: unknown[] = Reflect.getMetadata('design:paramtypes', type) ?? [];

      // A circular import leaves `undefined` here, and the worker would not start.
      expect([type.name, needed.includes(undefined)]).toEqual([type.name, false]);
    }
  });
});
