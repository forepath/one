import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  ExchangeRate,
  ExchangeRateInput,
  ExchangeRateListParams,
  ExchangeRatesFetchResult,
  ExchangeRatesOverview,
  ExchangeRatesPage,
} from '../types/exchange-rates.types';

function toParams(values: Record<string, string | number | null | undefined>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'string' ? value.trim() : String(value);

    if (text !== '') params = params.set(key, text);
  }

  return params;
}

/**
 * Exchange rates without accounting (`/admin/billing/exchange-rates`, scope `billing:admin`): currency status of the
 * request tenant and the installation-wide rate table. Writes need `canEdit` of the overview (403 otherwise).
 */
@Injectable({
  providedIn: 'root',
})
export class AdminExchangeRatesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/exchange-rates`;
  }

  overview(): Observable<ExchangeRatesOverview> {
    return this.http.get<ExchangeRatesOverview>(`${this.baseUrl}/overview`);
  }

  list(params: ExchangeRateListParams = {}): Observable<ExchangeRatesPage> {
    const { searchCodes, ...rest } = params;

    return this.http.get<ExchangeRatesPage>(this.baseUrl, {
      params: toParams({ ...rest, ...(searchCodes?.length ? { searchCodes: searchCodes.join(',') } : {}) }),
    });
  }

  setRate(input: ExchangeRateInput): Observable<ExchangeRate> {
    return this.http.post<ExchangeRate>(this.baseUrl, input);
  }

  fetchEcb(): Observable<ExchangeRatesFetchResult> {
    return this.http.post<ExchangeRatesFetchResult>(`${this.baseUrl}/fetch`, {});
  }
}
