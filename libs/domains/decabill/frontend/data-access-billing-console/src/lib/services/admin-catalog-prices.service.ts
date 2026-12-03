import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { CatalogPricePreview, CatalogPricePreviewParams } from '../types/catalog-prices.types';

/**
 * Per-currency catalog prices for the admin editors (`/admin/billing/catalog-prices`, scope `catalog:admin`). Explicit
 * prices are saved with the item itself (`prices` on the plan / addon / meter / promotion payloads).
 */
@Injectable({
  providedIn: 'root',
})
export class AdminCatalogPricesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/catalog-prices`;
  }

  /** Effective price of an EUR amount in the tenant's currencies in use plus `currencies` (null without a rate). */
  preview(params: CatalogPricePreviewParams): Observable<CatalogPricePreview> {
    let query = new HttpParams().set('targetType', params.targetType).set('eurAmount', String(params.eurAmount));

    if (params.targetId) {
      query = query.set('targetId', params.targetId);
    }

    const currencies = (params.currencies ?? []).map((code) => code.trim().toUpperCase()).filter(Boolean);

    if (currencies.length > 0) {
      query = query.set('currencies', [...new Set(currencies)].join(','));
    }

    return this.http.get<CatalogPricePreview>(`${this.baseUrl}/preview`, { params: query });
  }
}
