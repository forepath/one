import { REQUIRE_SCOPES_KEY, USERS_ROLES_KEY, UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ExchangeRatesQueryDto } from '../dto/exchange-rates.dto';

import { AdminExchangeRatesController } from './admin-exchange-rates.controller';

describe('AdminExchangeRatesController', () => {
  const overviews = { overview: jest.fn(), assertCanEdit: jest.fn() };
  const rates = { listRates: jest.fn(), setManualRate: jest.fn(), fetchEcbRates: jest.fn() };
  const auditLog = { log: jest.fn() };
  const controller = new AdminExchangeRatesController(overviews as never, rates as never, auditLog as never);
  const req = { user: { id: 'user-1' } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('is restricted to admins and managers with the billing:admin scope (no accounting guard)', () => {
    expect(Reflect.getMetadata(USERS_ROLES_KEY, AdminExchangeRatesController)).toEqual([
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminExchangeRatesController)).toEqual(['billing:admin']);
    // Rate changes apply to every tenant: own scope
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminExchangeRatesController.prototype.setRate)).toEqual([
      'exchange_rates:admin',
    ]);
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminExchangeRatesController.prototype.fetchRates)).toEqual([
      'exchange_rates:admin',
    ]);
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, AdminExchangeRatesController.prototype.list)).toBeUndefined();
    expect(Reflect.getMetadata('__guards__', AdminExchangeRatesController)).toBeUndefined();
  });

  it('returns the overview of the service', async () => {
    const overview = { functionalCurrency: 'EUR', currencies: [], canEdit: true };

    overviews.overview.mockResolvedValue(overview);

    await expect(controller.overview()).resolves.toBe(overview);
  });

  it('lists rates with defaults and caps the limit', async () => {
    rates.listRates.mockResolvedValue({ items: [], total: 0 });

    await controller.list({});
    expect(rates.listRates).toHaveBeenLastCalledWith({
      currency: undefined,
      from: undefined,
      to: undefined,
      search: undefined,
      searchCodes: undefined,
      limit: 50,
      offset: 0,
    });

    await controller.list({ currency: 'USD', from: '2026-11-01', to: '2026-11-30', limit: 900, offset: 20 });
    expect(rates.listRates).toHaveBeenLastCalledWith({
      currency: 'USD',
      from: '2026-11-01',
      to: '2026-11-30',
      search: undefined,
      searchCodes: undefined,
      limit: 500,
      offset: 20,
    });
  });

  it('passes the search and the name-matched codes to the rate list', async () => {
    rates.listRates.mockResolvedValue({ items: [], total: 0 });

    await controller.list({ search: 'dollar', searchCodes: ['USD', 'AUD'] });
    expect(rates.listRates).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'dollar', searchCodes: ['USD', 'AUD'] }),
    );
  });

  it('sets a manual rate and writes an audit entry when writes are allowed', async () => {
    const stored = { id: 'r1', currency: 'USD', rateDate: '2026-12-01', rate: '1.05', source: 'manual' };

    rates.setManualRate.mockResolvedValue(stored);

    await expect(controller.setRate({ currency: 'USD', rateDate: '2026-12-01', rate: 1.05 }, req)).resolves.toBe(
      stored,
    );
    expect(overviews.assertCanEdit).toHaveBeenCalled();
    expect(rates.setManualRate).toHaveBeenCalledWith('USD', '2026-12-01', 1.05, 'user-1');
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'exchange_rate.set', level: 'info', userId: 'user-1' }),
    );
  });

  it('rejects writes when the tenant may not change installation-wide rates', async () => {
    overviews.assertCanEdit.mockImplementation(() => {
      throw new ForbiddenException();
    });

    await expect(controller.setRate({ currency: 'USD', rateDate: '2026-12-01', rate: 1.05 }, req)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(controller.fetchRates()).rejects.toThrow(ForbiddenException);
    expect(rates.setManualRate).not.toHaveBeenCalled();
    expect(rates.fetchEcbRates).not.toHaveBeenCalled();
    expect(auditLog.log).not.toHaveBeenCalled();
    overviews.assertCanEdit.mockReset();
  });

  it('fetches ECB rates when writes are allowed', async () => {
    rates.fetchEcbRates.mockResolvedValue(31);

    await expect(controller.fetchRates()).resolves.toEqual({ stored: 31 });
  });

  describe('ExchangeRatesQueryDto', () => {
    it('upper-cases the currency and converts paging values', async () => {
      const dto = plainToInstance(ExchangeRatesQueryDto, { currency: ' usd ', limit: '25', offset: '0' });

      await expect(validate(dto)).resolves.toHaveLength(0);
      expect(dto).toMatchObject({ currency: 'USD', limit: 25, offset: 0 });
    });

    it('splits and upper-cases the search codes and rejects unknown ones', async () => {
      const ok = plainToInstance(ExchangeRatesQueryDto, { search: 'dollar', searchCodes: 'usd, aud,CAD' });

      await expect(validate(ok)).resolves.toHaveLength(0);
      expect(ok.searchCodes).toEqual(['USD', 'AUD', 'CAD']);

      const bad = plainToInstance(ExchangeRatesQueryDto, { searchCodes: 'USD,XAU' });

      expect((await validate(bad)).map((e) => e.property)).toEqual(['searchCodes']);
      expect(
        (await validate(plainToInstance(ExchangeRatesQueryDto, { search: 'x'.repeat(101) }))).map((e) => e.property),
      ).toEqual(['search']);
    });

    it('rejects invalid filters', async () => {
      const dto = plainToInstance(ExchangeRatesQueryDto, { currency: 'US', from: '1.12.2026', limit: '0' });
      const errors = await validate(dto);

      expect(errors.map((e) => e.property).sort()).toEqual(['currency', 'from', 'limit']);
    });
  });
});
