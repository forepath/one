import type { CustomerTask } from '@forepath/decabill/frontend/data-access-billing-console';

import { customerTaskPresenters, customerTaskRows } from './customer-task.presenters';

const task = (type: string, extra: Partial<CustomerTask> = {}): CustomerTask => ({
  type,
  itemId: type,
  severity: 'warning',
  occurredAt: null,
  params: { subscriptionId: 's1', serviceItemId: 'i1', name: 'web' },
  checkedUntil: null,
  ...extra,
});

describe('customer task presenters', () => {
  const presenters = customerTaskPresenters([]);

  it('words every type the server knows', () => {
    // Keep in line with CUSTOMER_TASK_TYPES of the backend.
    expect(Object.keys(presenters).sort()).toEqual([
      'cloud_account.invalid',
      'dns_account.invalid',
      'document.sign',
      'domain.nameservers_required',
      'domain.owner_unverified',
      'invoice.due',
      'invoice.overdue',
      'offer.pending',
      'service.antivirus_scanner_down',
      'service.antivirus_signatures_outdated',
      'service.antivirus_threats',
      'service.app_installations_failing',
      'service.backups_failed',
      'service.backups_no_target',
      'service.backups_overdue',
      'service.interconnect_link_down',
      'service.reboot_required',
      'service.security_updates_pending',
    ]);
  });

  it('shows amounts and leads to the place that solves the task', () => {
    const [invoice, reboot] = customerTaskRows(
      [
        task('invoice.overdue', { params: { number: 'R-1', amount: 12.5, currency: 'EUR', dueDate: '2026-12-01' } }),
        task('service.reboot_required'),
      ],
      presenters,
    );

    expect(invoice.title).toBe('Pay overdue invoice R-1');
    expect(invoice.meta).toContain('12.50');
    expect(reboot).toMatchObject({
      title: 'Restart web to finish its updates',
      link: '/subscriptions/s1/services/i1/update-manager',
    });
  });

  it('puts checked tasks last and keeps the order otherwise', () => {
    const rows = customerTaskRows(
      [task('invoice.due', { checkedUntil: '2026-12-31T23:00:00Z' }), task('offer.pending'), task('document.sign')],
      presenters,
    );

    expect(rows.map((row) => row.task.type)).toEqual(['offer.pending', 'document.sign', 'invoice.due']);
  });

  it('takes the words of add-ons and falls back to the service for unknown types', () => {
    const own = customerTaskPresenters([
      { customerTaskPresenters: () => ({ 'mod.firing': { title: () => 'Firing', link: () => '/x' } }) },
    ]);

    expect(customerTaskRows([task('mod.firing')], own)[0]).toMatchObject({ title: 'Firing', link: '/x' });
    expect(customerTaskRows([task('constructor')], own)[0]).toMatchObject({
      title: 'Check web',
      link: '/subscriptions/s1/services/i1/details',
    });
  });
});
