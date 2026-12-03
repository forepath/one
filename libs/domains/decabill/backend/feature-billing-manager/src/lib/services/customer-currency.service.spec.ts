import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import {
  BILLING_DEFAULT_CURRENCY_ENV,
  CustomerCurrencyBlocker,
  CustomerCurrencyChangeBlockedException,
  CustomerCurrencyService,
} from './customer-currency.service';

const NOTHING_OPEN = { subscriptions: 0, open_positions: 0, invoices: 0, offers: 0, promotions: 0 };

describe('CustomerCurrencyService', () => {
  const query = jest.fn();
  const dataSource = { manager: { query } };
  const customerProfiles = { findByUserId: jest.fn(), update: jest.fn() };
  const service = new CustomerCurrencyService(dataSource as never, customerProfiles as never);
  const originalDefault = process.env[BILLING_DEFAULT_CURRENCY_ENV];

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env[BILLING_DEFAULT_CURRENCY_ENV];
    query.mockResolvedValue([]);
  });

  afterAll(() => {
    if (originalDefault === undefined) {
      delete process.env[BILLING_DEFAULT_CURRENCY_ENV];
    } else {
      process.env[BILLING_DEFAULT_CURRENCY_ENV] = originalDefault;
    }
  });

  describe('resolve', () => {
    it('is EUR without profile value and tenant default', async () => {
      await expect(service.resolve('u1')).resolves.toBe('EUR');
    });

    it('falls back to the tenant default (unknown codes are ignored)', async () => {
      process.env[BILLING_DEFAULT_CURRENCY_ENV] = ' chf ';
      await expect(service.resolve('u1')).resolves.toBe('CHF');

      process.env[BILLING_DEFAULT_CURRENCY_ENV] = 'ABC';
      expect(service.tenantDefaultCurrency()).toBe('EUR');
    });

    it('prefers the profile value', async () => {
      process.env[BILLING_DEFAULT_CURRENCY_ENV] = 'CHF';
      query.mockResolvedValue([{ user_id: 'u1', billing_currency: 'usd' }]);

      await expect(service.resolve('u1')).resolves.toBe('USD');
    });

    it('resolves many users in one query', async () => {
      query.mockResolvedValue([{ user_id: 'u2', billing_currency: 'GBP' }]);

      const map = await service.resolveMany(['u1', 'u2', 'u1']);

      expect(map).toEqual(
        new Map([
          ['u1', 'EUR'],
          ['u2', 'GBP'],
        ]),
      );
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][1]).toEqual([['u1', 'u2']]);
    });

    it('skips the query for no users', async () => {
      await expect(service.resolveMany([])).resolves.toEqual(new Map());
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('assertChangeable', () => {
    it('passes when nothing is open', async () => {
      query.mockResolvedValue([NOTHING_OPEN]);

      await expect(service.assertChangeable('u1')).resolves.toBeUndefined();
      await expect(service.isChangeable('u1')).resolves.toBe(true);

      const sql = query.mock.calls[0][0] as string;

      expect(sql).toContain("billing_subscriptions WHERE user_id = $1 AND status <> 'canceled'");
      expect(sql).toContain('billing_open_positions WHERE user_id = $1 AND invoice_ref_id IS NULL');
      expect(sql).toContain("status NOT IN ('draft', 'void') AND balance_due <> 0");
      expect(sql).toContain("o.status = 'archived' OR (o.status = 'accepted'");
      expect(sql).toContain("li.fulfillment_status <> 'completed'");
      expect(sql).toContain("status = 'active' AND COALESCE(remaining_amount_net, 0) > 0");
    });

    it.each<CustomerCurrencyBlocker>(['subscriptions', 'open_positions', 'invoices', 'offers', 'promotions'])(
      'blocks on open %s',
      async (reason) => {
        query.mockResolvedValue([{ ...NOTHING_OPEN, [reason]: 2 }]);

        const error = await service.assertChangeable('u1').catch((e: unknown) => e);

        expect(error).toBeInstanceOf(CustomerCurrencyChangeBlockedException);
        expect(error).toBeInstanceOf(ConflictException);
        expect((error as CustomerCurrencyChangeBlockedException).blockers).toEqual([{ reason, count: 2 }]);
        expect((error as ConflictException).getResponse()).toMatchObject({ blockers: [{ reason, count: 2 }] });
      },
    );
  });

  describe('change', () => {
    const profile = { id: 'p1', userId: 'u1', billingCurrency: null as string | null };

    beforeEach(() => {
      profile.billingCurrency = null;
      customerProfiles.findByUserId.mockResolvedValue(profile);
      query.mockResolvedValue([NOTHING_OPEN]);
    });

    it('stores a known currency when nothing is open', async () => {
      await expect(service.change('u1', 'usd')).resolves.toBe('USD');
      expect(customerProfiles.update).toHaveBeenCalledWith('p1', { billingCurrency: 'USD' });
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
      query.mockResolvedValue([{ ...NOTHING_OPEN, invoices: 1 }]);

      await expect(service.change('u1', 'USD')).rejects.toBeInstanceOf(CustomerCurrencyChangeBlockedException);
      expect(customerProfiles.update).not.toHaveBeenCalled();
    });

    it('is a no-op when the stored value does not change', async () => {
      profile.billingCurrency = 'USD';

      await expect(service.change('u1', 'usd')).resolves.toBe('USD');
      expect(query).not.toHaveBeenCalled();
      expect(customerProfiles.update).not.toHaveBeenCalled();
    });

    it('stores the tenant default explicitly without the open check (effective currency unchanged)', async () => {
      query.mockResolvedValue([{ ...NOTHING_OPEN, subscriptions: 3 }]);

      await expect(service.change('u1', 'EUR')).resolves.toBe('EUR');
      expect(customerProfiles.update).toHaveBeenCalledWith('p1', { billingCurrency: 'EUR' });
    });

    it('null stores the current tenant default code', async () => {
      process.env[BILLING_DEFAULT_CURRENCY_ENV] = 'CHF';
      profile.billingCurrency = 'USD';

      await expect(service.change('u1', null)).resolves.toBe('CHF');
      expect(customerProfiles.update).toHaveBeenCalledWith('p1', { billingCurrency: 'CHF' });
    });

    it('an existing profile keeps its currency when the tenant default changes', async () => {
      // Backfilled / stored at creation: the profile carries EUR explicitly.
      query.mockResolvedValue([{ user_id: 'u1', billing_currency: 'EUR' }]);
      process.env[BILLING_DEFAULT_CURRENCY_ENV] = 'USD';

      await expect(service.resolve('u1')).resolves.toBe('EUR');
    });
  });
});
