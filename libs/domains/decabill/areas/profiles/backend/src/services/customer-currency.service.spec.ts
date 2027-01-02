import { BadRequestException, NotFoundException } from '@nestjs/common';

import { CustomerCurrencyChangeBlockedException } from '../utils/customer-currency-change-blocked-exception.utils';

import { CustomerCurrencyService } from './customer-currency.service';

describe('CustomerCurrencyService', () => {
  const listBillingCurrencies = jest.fn();
  const customerProfiles = { findByUserId: jest.fn(), listBillingCurrencies, update: jest.fn() };
  const contributions = { listCurrencyBlockers: jest.fn() };
  const events = { publishCustomer: jest.fn() };
  const defaults = { findCurrency: jest.fn(), findLanguage: jest.fn() };
  const service = new CustomerCurrencyService(
    customerProfiles as never,
    contributions as never,
    events as never,
    defaults,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    contributions.listCurrencyBlockers.mockResolvedValue([]);
    listBillingCurrencies.mockResolvedValue([]);
  });

  describe('resolve', () => {
    it('is EUR without profile value and tenant default', async () => {
      await expect(service.resolve('u1')).resolves.toBe('EUR');
    });

    it('falls back to the tenant default (unknown codes are ignored)', async () => {
      defaults.findCurrency.mockReturnValue(' chf ');
      await expect(service.resolve('u1')).resolves.toBe('CHF');

      defaults.findCurrency.mockReturnValue('ABC');
      expect(service.tenantDefaultCurrency()).toBe('EUR');
    });

    it('prefers the profile value', async () => {
      defaults.findCurrency.mockReturnValue('CHF');
      listBillingCurrencies.mockResolvedValue([{ userId: 'u1', currency: 'usd' }]);

      await expect(service.resolve('u1')).resolves.toBe('USD');
    });

    it('resolves many users in one query', async () => {
      listBillingCurrencies.mockResolvedValue([{ userId: 'u2', currency: 'GBP' }]);

      const map = await service.resolveMany(['u1', 'u2', 'u1']);

      expect(map).toEqual(
        new Map([
          ['u1', 'EUR'],
          ['u2', 'GBP'],
        ]),
      );
      expect(listBillingCurrencies).toHaveBeenCalledTimes(1);
      expect(listBillingCurrencies.mock.calls[0][0]).toEqual(['u1', 'u2']);
    });

    it('skips the query for no users', async () => {
      await expect(service.resolveMany([])).resolves.toEqual(new Map());
      expect(listBillingCurrencies).not.toHaveBeenCalled();
    });
  });

  it('only allows a change while nothing is open', async () => {
    const manager = {} as never;

    await expect(service.assertChangeable('u1', manager)).resolves.toBeUndefined();
    expect(contributions.listCurrencyBlockers).toHaveBeenCalledWith('u1', manager);

    contributions.listCurrencyBlockers.mockResolvedValue([{ reason: 'invoices', count: 2 }]);

    await expect(service.assertChangeable('u1')).rejects.toMatchObject({
      blockers: [{ reason: 'invoices', count: 2 }],
      status: 409,
    });
  });

  describe('change', () => {
    const profile = { id: 'p1', userId: 'u1', billingCurrency: null as string | null };

    beforeEach(() => {
      profile.billingCurrency = null;
      customerProfiles.findByUserId.mockResolvedValue(profile);
    });

    it('stores a known currency when nothing is open', async () => {
      await expect(service.change('u1', 'usd')).resolves.toBe('USD');
      expect(customerProfiles.update).toHaveBeenCalledWith('p1', { billingCurrency: 'USD' });
      expect(events.publishCustomer).toHaveBeenCalledWith('updated', profile, ['currency']);
    });

    it('rejects unknown currencies', async () => {
      await expect(service.change('u1', 'ABC')).rejects.toBeInstanceOf(BadRequestException);
      expect(customerProfiles.update).not.toHaveBeenCalled();
    });

    it('404s without a billing profile', async () => {
      customerProfiles.findByUserId.mockResolvedValue(null);

      await expect(service.change('u1', 'USD')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses while something is open', async () => {
      contributions.listCurrencyBlockers.mockResolvedValue([{ reason: 'invoices', count: 1 }]);

      await expect(service.change('u1', 'USD')).rejects.toBeInstanceOf(CustomerCurrencyChangeBlockedException);
      expect(customerProfiles.update).not.toHaveBeenCalled();
    });

    it('is a no-op when the stored value does not change', async () => {
      profile.billingCurrency = 'USD';

      await expect(service.change('u1', 'usd')).resolves.toBe('USD');
      expect(contributions.listCurrencyBlockers).not.toHaveBeenCalled();
      expect(customerProfiles.update).not.toHaveBeenCalled();
    });

    it('stores the tenant default explicitly without the open check (effective currency unchanged)', async () => {
      contributions.listCurrencyBlockers.mockResolvedValue([{ reason: 'subscriptions', count: 3 }]);

      await expect(service.change('u1', 'EUR')).resolves.toBe('EUR');
      expect(customerProfiles.update).toHaveBeenCalledWith('p1', { billingCurrency: 'EUR' });
    });

    it('null stores the current tenant default code', async () => {
      defaults.findCurrency.mockReturnValue('CHF');
      profile.billingCurrency = 'USD';

      await expect(service.change('u1', null)).resolves.toBe('CHF');
      expect(customerProfiles.update).toHaveBeenCalledWith('p1', { billingCurrency: 'CHF' });
    });

    it('an existing profile keeps its currency when the tenant default changes', async () => {
      // Backfilled / stored at creation: the profile carries EUR explicitly.
      listBillingCurrencies.mockResolvedValue([{ userId: 'u1', currency: 'EUR' }]);
      defaults.findCurrency.mockReturnValue('USD');

      await expect(service.resolve('u1')).resolves.toBe('EUR');
    });
  });
});
