import { AccountingConfigService } from '../accounting/services/accounting-config.service';

import { BooksService } from './books.service';

describe('BooksService', () => {
  const config = { isEnabled: () => true, getConfig: () => ({ functionalCurrency: 'CHF' }) };
  const moduleRef = { get: jest.fn(() => config) };
  const service = new BooksService(moduleRef as never);

  it('answers with the accounting configuration', () => {
    expect(service.isEnabled()).toBe(true);
    expect(service.functionalCurrency()).toBe('CHF');
    expect(moduleRef.get).toHaveBeenCalledWith(AccountingConfigService, { strict: false });
  });
});
