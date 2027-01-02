import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { map, type Observable } from 'rxjs';

import { DOMAIN_LIST_LIMIT } from '../constants/domain-manager.constants';
import type { DomainAccountChoice, DomainCustomerProfile, DomainDnsAccount } from '../types/domain-order.types';

/** Profile and own accounts of the signed-in customer. They belong to the host. */
@Injectable()
export class DomainHostService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  getProfile(): Observable<DomainCustomerProfile> {
    return this.http.get<DomainCustomerProfile>(`${this.apiUrl}/customer-profile`);
  }

  /** Valid, active registrar accounts for plans of a service type. */
  listAccountChoices(serviceTypeId: string): Observable<DomainAccountChoice[]> {
    return this.http.get<DomainAccountChoice[]>(`${this.apiUrl}/customer-cloud-accounts/choices`, {
      params: { serviceTypeId },
    });
  }

  /** DNS accounts that a zone can be created in. */
  listDnsAccounts(): Observable<DomainDnsAccount[]> {
    return this.http
      .get<{
        items: Array<DomainDnsAccount & { isActive: boolean; status: string }>;
      }>(`${this.apiUrl}/customer-dns-accounts`, { params: { limit: DOMAIN_LIST_LIMIT } })
      .pipe(map(({ items }) => items.filter(({ isActive, status }) => isActive && status === 'valid')));
  }
}
