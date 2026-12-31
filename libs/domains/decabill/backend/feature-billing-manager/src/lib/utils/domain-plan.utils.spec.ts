import { BillingIntervalType } from '../entities/service-plan.entity';

import { assertDomainOrderConfirmed, assertDomainPlanBilling } from './domain-plan.utils';

describe('domain plan utils', () => {
  const year = { billingIntervalType: BillingIntervalType.YEAR, billingIntervalValue: 1, billInAdvance: true };

  it('accepts one year in advance only', () => {
    expect(() => assertDomainPlanBilling(year)).not.toThrow();
    expect(() => assertDomainPlanBilling({ ...year, billInAdvance: false })).toThrow('one year in advance');
    expect(() => assertDomainPlanBilling({ ...year, billingIntervalValue: 2 })).toThrow('one year in advance');
    expect(() => assertDomainPlanBilling({ ...year, billingIntervalType: BillingIntervalType.MONTH })).toThrow();
  });

  it('needs a confirmation that is really true', () => {
    expect(() => assertDomainOrderConfirmed(true)).not.toThrow();
    expect(() => assertDomainOrderConfirmed(undefined)).toThrow('confirm the order');
    expect(() => assertDomainOrderConfirmed('true' as never)).toThrow('confirm the order');
  });
});
