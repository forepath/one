import '@angular/localize/init';

import { TestBed } from '@angular/core/testing';
import { AdminExchangeRatesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import {
  ExchangeRatesPageComponent,
  exchangeRateFormValid,
  exchangeRateSearch,
  formatExchangeRate,
} from './exchange-rates-page.component';

describe('exchange rates page helpers', () => {
  it('searches by text and adds the codes whose currency name matches', () => {
    expect(exchangeRateSearch(undefined)).toEqual({});
    expect(exchangeRateSearch('  ')).toEqual({});
    expect(exchangeRateSearch('US')).toEqual({ search: 'US' });
    expect(exchangeRateSearch('2026-12')).toEqual({ search: '2026-12' });

    const dollar = exchangeRateSearch('dollar');

    expect(dollar.search).toBe('dollar');
    expect(dollar.searchCodes).toEqual(expect.arrayContaining(['USD', 'AUD', 'CAD']));
    expect(dollar.searchCodes).not.toContain('EUR');
  });

  it('formats rates with four to six decimals', () => {
    expect(formatExchangeRate('1.0512')).toMatch(/^1[.,]0512$/);
    expect(formatExchangeRate(162.123456)).toMatch(/^162[.,]123456$/);
    expect(formatExchangeRate(null)).toBe('-');
    expect(formatExchangeRate('x')).toBe('-');
  });

  it('accepts a known non-EUR currency, a date and a positive rate', () => {
    expect(exchangeRateFormValid({ currency: ' usd ', rateDate: '2026-12-01', rate: '1.05' })).toBe(true);
    expect(exchangeRateFormValid({ currency: 'EUR', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'US', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'XYZ', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'XAU', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: '', rateDate: '2026-12-01', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'USD', rateDate: '', rate: 1 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'USD', rateDate: '2026-12-01', rate: 0 })).toBe(false);
    expect(exchangeRateFormValid({ currency: 'USD', rateDate: '2026-12-01', rate: null })).toBe(false);
  });
});

describe('ExchangeRatesPageComponent feedback', () => {
  const notify = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
    result: jest.fn(),
    notify: jest.fn(),
  };
  let service: Record<string, jest.Mock>;
  let component: ExchangeRatesPageComponent;

  beforeEach(() => {
    jest.clearAllMocks();
    service = {
      overview: jest.fn(() => of(null)),
      list: jest.fn(() => of({ items: [], total: 0 })),
      setRate: jest.fn(() => of({})),
      fetchEcb: jest.fn(() => of({ stored: 3 })),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminExchangeRatesService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ExchangeRatesPageComponent());
    jest.spyOn(component, 'reload').mockImplementation(() => undefined);
  });

  it('asks the server with search, filters and page', () => {
    TestBed.tick();
    expect(service['list']).toHaveBeenLastCalledWith({
      currency: undefined,
      from: undefined,
      to: undefined,
      limit: 25,
      offset: 0,
    });

    component.rates.query.patch({ currency: 'usd', from: '2026-12-01' });
    TestBed.tick();
    expect(service['list']).toHaveBeenLastCalledWith(expect.objectContaining({ currency: 'USD', from: '2026-12-01' }));
    expect(component.rates.query.activeCount()).toBe(2);

    service['list'].mockReturnValue(throwError(() => new Error('Down')));
    component.rates.reload();
    expect(component.rates.error()).toBe('Down');
  });

  it('toasts the ECB fetch result and its failure', () => {
    component.fetchEcb();
    expect(notify.success).toHaveBeenCalledWith('ECB reference rates fetched: 3 rates stored.');

    service['fetchEcb'].mockReturnValue(throwError(() => new Error('ECB down')));
    component.fetchEcb();
    expect(notify.error).toHaveBeenCalledWith('ECB down');
    expect(component.mutationError()).toBeNull();
  });

  it('toasts a saved rate and keeps a failed save inline in the dialog', () => {
    component.rateForm = { currency: 'USD', rateDate: '2026-12-01', rate: 1.05 };
    service['setRate'].mockReturnValue(throwError(() => new Error('Rate exists')));
    component.submitRate();
    expect(component.mutationError()).toBe('Rate exists');
    expect(notify.error).not.toHaveBeenCalled();

    service['setRate'].mockReturnValue(of({}));
    component.submitRate();
    expect(notify.success).toHaveBeenCalledWith(expect.stringContaining('saved.'));
  });
});
