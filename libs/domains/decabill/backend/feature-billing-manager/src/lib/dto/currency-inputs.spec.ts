import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { FxRateDto } from '../accounting/dto/accounting.dto';
import { CreateInventoryArticleDto } from '../inventory/dto/inventory.dto';

import { ExchangeRatesQueryDto } from './exchange-rates.dto';
import { CreateManualInvoiceDto } from './manual-invoice.dto';

describe('currency inputs', () => {
  it('only accept known currencies', () => {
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
