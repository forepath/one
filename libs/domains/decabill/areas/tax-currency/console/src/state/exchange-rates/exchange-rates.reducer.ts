import type { ExchangeRate, ExchangeRatesOverview } from '@decabill/tax-currency-api';
import { createReducer, on } from '@ngrx/store';

import type { ExchangeRateQuery } from '../../types/exchange-rates.types';

import { ExchangeRatesActions } from './exchange-rates.actions';

export const EXCHANGE_RATES_STATE = 'exchangeRates';

export interface ExchangeRatesState {
  overview: ExchangeRatesOverview | null;
  overviewError: string | null;
  query: ExchangeRateQuery;
  rates: ExchangeRate[];
  total: number;
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  saveError: string | null;
  isFetching: boolean;
}

export const INITIAL_EXCHANGE_RATES_STATE: ExchangeRatesState = {
  overview: null,
  overviewError: null,
  query: {},
  rates: [],
  total: 0,
  isLoading: false,
  error: null,
  isSaving: false,
  saveError: null,
  isFetching: false,
};

export const exchangeRatesReducer = createReducer(
  INITIAL_EXCHANGE_RATES_STATE,
  on(ExchangeRatesActions.loadOverviewSuccess, (state, { overview }) => ({ ...state, overview, overviewError: null })),
  on(ExchangeRatesActions.loadOverviewFailure, (state, { error }) => ({ ...state, overviewError: error })),
  on(ExchangeRatesActions.loadRates, (state, { query }) => ({ ...state, query, isLoading: true })),
  on(ExchangeRatesActions.loadRatesSuccess, (state, { page }) => ({
    ...state,
    rates: page.items,
    total: page.total,
    isLoading: false,
    error: null,
  })),
  on(ExchangeRatesActions.loadRatesFailure, (state, { error }) => ({ ...state, isLoading: false, error })),
  on(ExchangeRatesActions.openForm, (state) => ({ ...state, saveError: null })),
  on(ExchangeRatesActions.setRate, (state) => ({ ...state, isSaving: true, saveError: null })),
  on(ExchangeRatesActions.setRateSuccess, (state) => ({ ...state, isSaving: false })),
  on(ExchangeRatesActions.setRateFailure, (state, { error }) => ({ ...state, isSaving: false, saveError: error })),
  on(ExchangeRatesActions.fetchEcbRates, (state) => ({ ...state, isFetching: true })),
  on(ExchangeRatesActions.fetchEcbRatesSuccess, ExchangeRatesActions.fetchEcbRatesFailure, (state) => ({
    ...state,
    isFetching: false,
  })),
);
