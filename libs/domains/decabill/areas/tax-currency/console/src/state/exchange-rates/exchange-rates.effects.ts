import { inject } from '@angular/core';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, exhaustMap, map, merge, of, switchMap, tap, withLatestFrom } from 'rxjs';

import { ExchangeRatesService } from '../../services/exchange-rates.service';
import { getRequestErrorMessage } from '../../utils/request-error.utils';

import { ExchangeRatesActions } from './exchange-rates.actions';
import { selectRatesQuery } from './exchange-rates.selectors';

const loadOverview = createEffect(
  (actions = inject(Actions), rates = inject(ExchangeRatesService)) =>
    actions.pipe(
      ofType(
        ExchangeRatesActions.loadOverview,
        ExchangeRatesActions.reload,
        ExchangeRatesActions.setRateSuccess,
        ExchangeRatesActions.fetchEcbRatesSuccess,
      ),
      switchMap(() =>
        rates.getOverview().pipe(
          map((overview) => ExchangeRatesActions.loadOverviewSuccess({ overview })),
          catchError((error: unknown) =>
            of(
              ExchangeRatesActions.loadOverviewFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@tax-currency-overviewFailed:The currencies could not be loaded.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const loadRates = createEffect(
  (actions = inject(Actions), store = inject(Store), rates = inject(ExchangeRatesService)) =>
    actions.pipe(
      ofType(
        ExchangeRatesActions.loadRates,
        ExchangeRatesActions.reload,
        ExchangeRatesActions.setRateSuccess,
        ExchangeRatesActions.fetchEcbRatesSuccess,
      ),
      withLatestFrom(store.select(selectRatesQuery)),
      switchMap(([, query]) =>
        rates.list(query).pipe(
          map((page) => ExchangeRatesActions.loadRatesSuccess({ page })),
          catchError((error: unknown) =>
            of(
              ExchangeRatesActions.loadRatesFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@tax-currency-ratesFailed:The exchange rates could not be loaded.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const setRate = createEffect(
  (actions = inject(Actions), rates = inject(ExchangeRatesService)) =>
    actions.pipe(
      ofType(ExchangeRatesActions.setRate),
      exhaustMap(({ input }) =>
        rates.setRate(input).pipe(
          map(() => ExchangeRatesActions.setRateSuccess({ input })),
          catchError((error: unknown) =>
            of(
              ExchangeRatesActions.setRateFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@tax-currency-saveFailed:The rate could not be saved.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const fetchEcbRates = createEffect(
  (actions = inject(Actions), rates = inject(ExchangeRatesService)) =>
    actions.pipe(
      ofType(ExchangeRatesActions.fetchEcbRates),
      exhaustMap(() =>
        rates.fetchEcbRates().pipe(
          map(({ stored }) => ExchangeRatesActions.fetchEcbRatesSuccess({ stored })),
          catchError((error: unknown) =>
            of(
              ExchangeRatesActions.fetchEcbRatesFailure({
                error: getRequestErrorMessage(
                  error,
                  $localize`:@@tax-currency-fetchFailed:The ECB rates could not be fetched.`,
                ),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);
const reportResults = createEffect(
  (actions = inject(Actions), notify = inject(NOTIFY)) =>
    merge(
      actions.pipe(
        ofType(ExchangeRatesActions.setRateSuccess),
        tap(({ input }) => {
          const currency = input.currency;
          const date = formatBillingDate(input.rateDate);

          notify.success($localize`:@@tax-currency-rateSaved:Rate for ${currency}:currency: on ${date}:date: saved.`);
        }),
      ),
      actions.pipe(
        ofType(ExchangeRatesActions.fetchEcbRatesSuccess),
        tap(({ stored: count }) =>
          notify.success(
            $localize`:@@tax-currency-ecbStored:ECB reference rates fetched: ${count}:count: rates stored.`,
          ),
        ),
      ),
      actions.pipe(
        ofType(ExchangeRatesActions.fetchEcbRatesFailure),
        tap(({ error }) => notify.error(error)),
      ),
    ),
  { functional: true, dispatch: false },
);

export const exchangeRatesEffects = { loadOverview, loadRates, setRate, fetchEcbRates, reportResults };
