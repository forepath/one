import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { map, type Observable } from 'rxjs';

import type { DnsAccount, DnsAccountZone, DnsZone, DnsZoneStatus } from '../types/dns-zones.types';

/** Zones of the administration and own DNS accounts of customers. Both belong to the host. */
@Injectable()
export class DnsHostService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  listZones(): Observable<DnsZone[]> {
    return this.http.get<DnsZone[]>(`${this.apiUrl}/admin/billing/dns/zones`);
  }

  verifyZone(id: string): Observable<{ status: DnsZoneStatus }> {
    return this.http.post<{ status: DnsZoneStatus }>(
      `${this.apiUrl}/admin/billing/dns/zones/${encodeURIComponent(id)}/verify`,
      {},
    );
  }

  listAccounts(): Observable<DnsAccount[]> {
    return this.http
      .get<{ items: DnsAccount[] }>(`${this.apiUrl}/customer-dns-accounts`, { params: { limit: 100 } })
      .pipe(map(({ items }) => items));
  }

  /** Zones that exist in the account (asks the provider). */
  listAccountZones(accountId: string): Observable<DnsAccountZone[]> {
    return this.http.get<DnsAccountZone[]>(
      `${this.apiUrl}/customer-dns-accounts/${encodeURIComponent(accountId)}/zones`,
    );
  }
}
