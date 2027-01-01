import '@angular/localize/init';
import { matchesOrderPlanType, orderPlanTypeOptions, resolveOrderPlanType } from './order-plan-type-filter.util';

const types = [
  { id: 't-server', name: 'Servers' },
  { id: 't-domain', name: 'Domains' },
  { id: 't-domain2', name: 'More domains' },
  { id: 't-unused', name: 'Unused' },
] as never;
const server = { serviceTypeId: 't-server', serviceKind: 'server' } as const;
const domain = { serviceTypeId: 't-domain', serviceKind: 'domain' } as const;
const domain2 = { serviceTypeId: 't-domain2', serviceKind: 'domain' } as const;
const billingOnly = { serviceTypeId: null, serviceKind: 'server' } as const;

describe('order plan type filter', () => {
  it('offers the types of the plans, sorted, and the rest as "Other"', () => {
    expect(orderPlanTypeOptions([server, domain, billingOnly], types).map(({ label }) => label)).toEqual([
      'Domains',
      'Servers',
      'Other',
    ]);
  });

  it('resolves the domain preset to the only domain type, or to all of them', () => {
    expect(resolveOrderPlanType('domain', [server, domain], types)).toBe('t-domain');
    expect(resolveOrderPlanType('domain', [server, domain, domain2], types)).toBe('domain');
    expect(resolveOrderPlanType('domain', [server], types)).toBe('');
    expect(resolveOrderPlanType('t-unused', [server], types)).toBe('');
    expect(resolveOrderPlanType('', [server], types)).toBe('');
  });

  it('matches plans', () => {
    expect(matchesOrderPlanType(server, '', types)).toBe(true);
    expect(matchesOrderPlanType(domain2, 'domain', types)).toBe(true);
    expect(matchesOrderPlanType(server, 't-domain', types)).toBe(false);
    expect(matchesOrderPlanType(billingOnly, 'other', types)).toBe(true);
  });
});
