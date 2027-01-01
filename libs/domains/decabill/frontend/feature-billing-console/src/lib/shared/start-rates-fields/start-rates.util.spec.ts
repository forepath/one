import '@angular/localize/init';
import { formatSubscriptionPriceCell } from '../../billing-status-labels';
import { isDomainPlan, isDomainServiceType } from '../../domain-plan.util';
import { orderStartPriceRows, planStartPriceNote } from '../../start-price.util';

import { emptyStartRatesForm, startRatesForm, startRatesPayload } from './start-rates.util';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../../billing-country-options', () => ({ BILLING_COUNTRY_OPTIONS: [] }));

describe('start rates', () => {
  it('shows amounts as they were entered in the base currency', () => {
    const rates = { setupFee: '10', baseCurrencySetupFee: '11', firstBasePrice: '0' };

    expect(startRatesForm(rates, 'EUR').standard).toMatchObject({ setupFee: '10', firstBasePrice: '0' });
    expect(startRatesForm(rates, 'USD').standard.setupFee).toBe('11');
    expect(startRatesForm(null, 'EUR')).toEqual(emptyStartRatesForm());
  });

  it('removes empty amounts and everything a one-time or standard priced item cannot have', () => {
    const form = emptyStartRatesForm();

    form.standard.setupFee = ' 9,50 ';
    form.customerCloud.firstBasePrice = '1';

    expect(startRatesPayload(form, 'EUR', { recurring: true, customPricing: false })).toMatchObject({
      setupFee: '9.50',
      firstBasePrice: null,
      customerCloudFirstBasePrice: null,
    });
    expect(startRatesPayload(form, 'EUR', { recurring: true, customPricing: true }).customerCloudFirstBasePrice).toBe(
      '1',
    );
    expect(startRatesPayload(form, 'EUR', { recurring: false, customPricing: true })).toMatchObject({
      setupFee: null,
      customerCloudFirstBasePrice: null,
    });
  });

  it('writes the notes, a first price of 0 included', () => {
    expect(planStartPriceNote({ currency: 'EUR' }, 0, undefined)).toBeNull();
    expect(planStartPriceNote({ currency: 'EUR' }, 20, 0)).toMatch(/20.*0\.00/);
    expect(planStartPriceNote({ currency: 'EUR', priceUnavailable: true }, 20, 0)).toBeNull();
  });

  it('lists what makes the first invoice differ, the later price below the first one', () => {
    const pricing = {
      currency: 'EUR',
      totalGross: 15,
      setup: { totalGross: 5 },
      firstPeriod: { totalGross: 3, endsAt: '2027-01-30T00:00:00.000Z', days: 10, fullDays: 30 },
      firstRate: { totalGross: 9, endsAt: '2027-12-30T00:00:00.000Z' },
    };

    expect(orderStartPriceRows({ currency: 'EUR', totalGross: 15 } as never)).toEqual([]);
    expect(orderStartPriceRows({ ...pricing, priceUnavailable: true } as never)).toEqual([]);

    const rows = orderStartPriceRows(pricing as never);

    expect(rows.map(({ amount }) => amount)).toEqual([5, 3, 9, 15]);
    expect(rows[1].label).toContain('10 of 30');
    expect(rows[2].label).toContain('2027');
  });

  it('shows the later price of a subscription next to the running first one', () => {
    const interval = { value: 1, type: 'year' } as never;
    const cell = (firstPeriodEndsAt: string) =>
      formatSubscriptionPriceCell(15, interval, false, (amount) => `${amount} EUR`, {
        firstPeriodTotalPrice: 9,
        firstPeriodEndsAt,
      });

    expect(cell('2999-01-01T00:00:00.000Z')).toMatch(/^9 EUR.*15 EUR/);
    expect(cell('2020-01-01T00:00:00.000Z')).toMatch(/^15 EUR/);
  });
});

describe('domain plans', () => {
  it('knows them by their provider', () => {
    const providers = [
      { id: 'opensrs', serviceKind: 'domain' },
      { id: 'hetzner', serviceKind: 'server' },
    ] as never;
    const types = [
      { id: 't1', provider: 'opensrs' },
      { id: 't2', provider: 'hetzner' },
    ] as never;

    expect(isDomainPlan({ serviceKind: 'domain' })).toBe(true);
    expect(isDomainPlan(null)).toBe(false);
    expect(isDomainServiceType('t1', types, providers)).toBe(true);
    expect(isDomainServiceType('t2', types, providers)).toBe(false);
    expect(isDomainServiceType(null, types, providers)).toBe(false);
  });
});
