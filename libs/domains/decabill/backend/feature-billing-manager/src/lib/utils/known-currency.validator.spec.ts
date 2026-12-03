import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { IsOptional, validateSync } from 'class-validator';

import { FxRateDto } from '../accounting/dto/accounting.dto';
import { ExchangeRatesQueryDto } from '../dto/exchange-rates.dto';
import { CreateManualInvoiceDto } from '../dto/manual-invoice.dto';
import { CreateInventoryArticleDto } from '../inventory/dto/inventory.dto';

import { IsKnownCurrency } from './known-currency.validator';

class Probe {
  @IsOptional()
  @IsKnownCurrency()
  currency?: string;
}

const check = (currency: unknown) => {
  const probe = plainToInstance(Probe, { currency });

  return { value: probe.currency, errors: validateSync(probe) };
};

describe('IsKnownCurrency', () => {
  it('accepts known codes and normalizes case and whitespace', () => {
    expect(check('EUR')).toEqual({ value: 'EUR', errors: [] });
    expect(check(' usd ')).toEqual({ value: 'USD', errors: [] });
    expect(check('jpy').errors).toEqual([]);
  });

  it('rejects unknown, non-ISO and non-string values', () => {
    for (const value of ['XYZ', 'XAU', 'EURO', '', 42]) {
      const { errors } = check(value);

      expect(errors).toHaveLength(1);
      expect(errors[0].constraints).toEqual({ isKnownCurrency: 'currency must be a known ISO 4217 currency code' });
    }
  });

  it('keeps the currency optional (EUR default applies later)', () => {
    expect(check(undefined)).toEqual({ value: undefined, errors: [] });
  });

  it('is applied to the currency inputs of the DTOs', () => {
    const fx = plainToInstance(FxRateDto, { currency: 'XYZ', rateDate: '2026-01-01', rate: 1.1 });
    const query = plainToInstance(ExchangeRatesQueryDto, { currency: 'usd' });
    const invoice = plainToInstance(CreateManualInvoiceDto, { currency: 'ABC' });
    const article = plainToInstance(CreateInventoryArticleDto, { currency: 'chf' });

    expect(validateSync(fx).map((error) => error.property)).toContain('currency');
    expect(validateSync(query)).toEqual([]);
    expect(query.currency).toBe('USD');
    expect(validateSync(invoice).map((error) => error.property)).toContain('currency');
    expect(article.currency).toBe('CHF');
    expect(validateSync(article).map((error) => error.property)).not.toContain('currency');
  });
});
