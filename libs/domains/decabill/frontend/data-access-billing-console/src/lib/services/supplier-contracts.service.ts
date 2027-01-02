import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type Environment, ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { SupplierContractResponse } from '../types/suppliers.types';

/** Contracts with a supplier. */
@Injectable({ providedIn: 'root' })
export class SupplierContractsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject<Environment>(ENVIRONMENT).billing.urls.restApi;

  list(id: string, search?: string): Observable<SupplierContractResponse[]> {
    let httpParams = new HttpParams();

    if (search?.trim()) httpParams = httpParams.set('search', search.trim());

    return this.http.get<SupplierContractResponse[]>(`${this.apiUrl}/admin/billing/supplier-profiles/${id}/contracts`, {
      params: httpParams,
    });
  }
}
