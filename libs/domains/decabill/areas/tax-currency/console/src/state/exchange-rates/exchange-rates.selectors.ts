import { createFeatureSelector, createSelector } from '@ngrx/store';

import { EXCHANGE_RATES_STATE, type ExchangeRatesState } from './exchange-rates.reducer';

const selectState = createFeatureSelector<ExchangeRatesState>(EXCHANGE_RATES_STATE);

export const selectOverview = createSelector(selectState, ({ overview }) => overview);
export const selectOverviewError = createSelector(selectState, ({ overviewError }) => overviewError);
export const selectRatesQuery = createSelector(selectState, ({ query }) => query);
export const selectRates = createSelector(selectState, ({ rates }) => rates);
export const selectRatesTotal = createSelector(selectState, ({ total }) => total);
export const selectIsLoadingRates = createSelector(selectState, ({ isLoading }) => isLoading);
export const selectRatesError = createSelector(selectState, ({ error }) => error);
export const selectIsSavingRate = createSelector(selectState, ({ isSaving }) => isSaving);
export const selectSaveError = createSelector(selectState, ({ saveError }) => saveError);
export const selectIsFetchingRates = createSelector(selectState, ({ isFetching }) => isFetching);
