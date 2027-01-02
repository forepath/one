import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { ExchangeRateInput, ExchangeRateQuery } from '../../types/exchange-rates.types';

import { ExchangeRatesActions } from './exchange-rates.actions';
import {
  selectIsFetchingRates,
  selectIsLoadingRates,
  selectIsSavingRate,
  selectOverview,
  selectOverviewError,
  selectRates,
  selectRatesError,
  selectRatesTotal,
  selectSaveError,
} from './exchange-rates.selectors';

@Injectable()
export class ExchangeRatesFacade {
  private readonly store = inject(Store);

  readonly overview = this.store.selectSignal(selectOverview);
  readonly overviewError = this.store.selectSignal(selectOverviewError);
  readonly rates = this.store.selectSignal(selectRates);
  readonly total = this.store.selectSignal(selectRatesTotal);
  readonly isLoading = this.store.selectSignal(selectIsLoadingRates);
  readonly error = this.store.selectSignal(selectRatesError);
  readonly isSaving = this.store.selectSignal(selectIsSavingRate);
  readonly saveError = this.store.selectSignal(selectSaveError);
  readonly isFetching = this.store.selectSignal(selectIsFetchingRates);

  loadOverview(): void {
    this.store.dispatch(ExchangeRatesActions.loadOverview());
  }

  loadRates(query: ExchangeRateQuery): void {
    this.store.dispatch(ExchangeRatesActions.loadRates({ query }));
  }

  /** The overview and the same page of rates again, without a sign of loading. */
  reload(): void {
    this.store.dispatch(ExchangeRatesActions.reload());
  }

  openForm(): void {
    this.store.dispatch(ExchangeRatesActions.openForm());
  }

  setRate(input: ExchangeRateInput): void {
    this.store.dispatch(ExchangeRatesActions.setRate({ input }));
  }

  fetchEcbRates(): void {
    this.store.dispatch(ExchangeRatesActions.fetchEcbRates());
  }
}
