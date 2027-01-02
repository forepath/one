import { type Signal, signal, type WritableSignal } from '@angular/core';
import type { ExchangeRate, ExchangeRatesOverview } from '@decabill/tax-currency-api';

import type { ExchangeRatesFacade } from '../state/exchange-rates/exchange-rates.facade';

export function createTestRate(values: Partial<ExchangeRate> = {}): ExchangeRate {
  return {
    id: 'r1',
    currency: 'USD',
    rateDate: '2026-12-01',
    rate: '1.0512',
    source: 'ecb',
    createdAt: '2026-12-01T15:30:00Z',
    ...values,
  };
}

export function createTestOverview(values: Partial<ExchangeRatesOverview> = {}): ExchangeRatesOverview {
  return {
    functionalCurrency: 'EUR',
    currencies: [
      { currency: 'USD', documentCount: 3, rate: 1.0512, rateDate: '2026-12-01', source: 'ecb', hasCurrentRate: true },
      { currency: 'ARS', documentCount: 1, rate: null, rateDate: null, source: null, hasCurrentRate: false },
    ],
    missingCurrencies: ['ARS'],
    latestEcbRateDate: '2026-12-01',
    canEdit: true,
    ...values,
  };
}

/** The summary bar asks for the width of the window, which the test browser does not know. */
export function mockWindowWidth(): void {
  Object.assign(window, {
    matchMedia: () => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
  });
}

/** Values that tests can set, and calls that they can check. */
type Fake<T> = {
  [Name in keyof T]: T[Name] extends Signal<infer Value>
    ? WritableSignal<Value>
    : T[Name] extends (...values: infer Values) => infer Result
      ? jest.Mock<Result, Values>
      : never;
};

export function createTestRatesFacade(): Fake<ExchangeRatesFacade> {
  return {
    overview: signal<ExchangeRatesOverview | null>(null),
    overviewError: signal<string | null>(null),
    rates: signal<ExchangeRate[]>([]),
    total: signal(0),
    isLoading: signal(false),
    error: signal<string | null>(null),
    isSaving: signal(false),
    saveError: signal<string | null>(null),
    isFetching: signal(false),
    loadOverview: jest.fn(),
    loadRates: jest.fn(),
    reload: jest.fn(),
    openForm: jest.fn(),
    setRate: jest.fn(),
    fetchEcbRates: jest.fn(),
  };
}
