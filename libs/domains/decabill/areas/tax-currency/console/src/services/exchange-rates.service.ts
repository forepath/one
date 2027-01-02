import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { ExchangeRate, ExchangeRatePage, ExchangeRatesOverview } from '@decabill/tax-currency-api';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type { ExchangeRateInput, ExchangeRateQuery, FetchedRates } from '../types/exchange-rates.types';

function toParams(values: Record<string, string | number | null | undefined>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    const text = String(value ?? '').trim();

    if (text) params = params.set(key, text);
  }

  return params;
}

/** Exchange rates of the installation and the currencies of the tenant (`/admin/billing/exchange-rates`). */
@Injectable()
export class ExchangeRatesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${inject(API_URL)}/admin/billing/exchange-rates`;

  getOverview(): Observable<ExchangeRatesOverview> {
    return this.http.get<ExchangeRatesOverview>(`${this.baseUrl}/overview`);
  }

  list({ searchCodes, ...query }: ExchangeRateQuery = {}): Observable<ExchangeRatePage> {
    return this.http.get<ExchangeRatePage>(this.baseUrl, {
      params: toParams({ ...query, searchCodes: searchCodes?.join(',') }),
    });
  }

  setRate(input: ExchangeRateInput): Observable<ExchangeRate> {
    return this.http.post<ExchangeRate>(this.baseUrl, input);
  }

  fetchEcbRates(): Observable<FetchedRates> {
    return this.http.post<FetchedRates>(`${this.baseUrl}/fetch`, {});
  }
}
