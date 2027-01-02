import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { CatalogPriceInputDto } from './catalog-price-input.dto';

describe('CatalogPriceInputDto', () => {
  const errors = (input: object): string[] =>
    validateSync(plainToInstance(CatalogPriceInputDto, input)).map(({ property }) => property);

  it('takes an amount of at least 0 in a known currency', () => {
    expect(errors({ currency: 'USD', amount: '0' })).toEqual([]);
    expect(errors({ currency: 'USD', amount: 9.5 })).toEqual([]);
  });

  it('refuses anything else', () => {
    expect(errors({ currency: 'XXX', amount: -1 })).toEqual(['currency', 'amount']);
    expect(errors({ currency: 'USD', amount: 'free' })).toEqual(['amount']);
  });
});
