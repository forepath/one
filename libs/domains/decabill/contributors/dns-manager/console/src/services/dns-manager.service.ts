import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type {
  DnsGrant,
  DnsManagerOverview,
  DnsRecord,
  DnsRecordInput,
  DnsSubdomainSuggestion,
} from '../types/dns-manager.types';
import type { DnsGrantAccess } from '../types/dns-zones.types';

/** DNS Manager add-on of a service: customer (`dns:read` / `dns:write`) or admin mode (`dns:admin`). */
@Injectable()
export class DnsManagerService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  overview(subscriptionId: string, itemId: string, adminMode = false): Observable<DnsManagerOverview> {
    return this.http.get<DnsManagerOverview>(this.basePath(subscriptionId, itemId, adminMode));
  }

  claimSubdomain(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; generate?: boolean },
  ): Observable<DnsGrant> {
    return this.http.post<DnsGrant>(`${this.basePath(subscriptionId, itemId, false)}/subdomains`, input);
  }

  /** Generates a free label and holds it for this service; nothing is created until `claimSubdomain`. */
  suggestSubdomain(subscriptionId: string, itemId: string, zoneId: string): Observable<DnsSubdomainSuggestion> {
    return this.http.post<DnsSubdomainSuggestion>(
      `${this.basePath(subscriptionId, itemId, false)}/subdomains/suggest`,
      {
        zoneId,
      },
    );
  }

  /** Adds an own domain (optionally in an own DNS account) and assigns it to the service. */
  addCustomerZone(
    subscriptionId: string,
    itemId: string,
    input: { name: string; dnsAccountId?: string | null },
    adminMode = false,
  ): Observable<DnsGrant> {
    return this.http.post<DnsGrant>(`${this.basePath(subscriptionId, itemId, adminMode)}/zones`, {
      name: input.name,
      ...(input.dnsAccountId ? { dnsAccountId: input.dnsAccountId } : {}),
    });
  }

  createGrant(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; access?: DnsGrantAccess },
  ): Observable<DnsGrant> {
    return this.http.post<DnsGrant>(`${this.basePath(subscriptionId, itemId, true)}/grants`, input);
  }

  updateGrantAccess(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    access: DnsGrantAccess,
  ): Observable<DnsGrant> {
    return this.http.post<DnsGrant>(
      `${this.basePath(subscriptionId, itemId, true)}/grants/${encodeURIComponent(grantId)}`,
      { access },
    );
  }

  removeGrant(subscriptionId: string, itemId: string, grantId: string, adminMode = false): Observable<void> {
    return this.http.delete<void>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/grants/${encodeURIComponent(grantId)}`,
    );
  }

  listRecords(subscriptionId: string, itemId: string, grantId: string, adminMode = false): Observable<DnsRecord[]> {
    return this.http.get<DnsRecord[]>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/grants/${encodeURIComponent(grantId)}/records`,
    );
  }

  createRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    input: DnsRecordInput,
    adminMode = false,
  ): Observable<DnsRecord> {
    return this.http.post<DnsRecord>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/grants/${encodeURIComponent(grantId)}/records`,
      input,
    );
  }

  updateRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    input: DnsRecordInput,
    adminMode = false,
  ): Observable<DnsRecord> {
    return this.http.put<DnsRecord>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/grants/${encodeURIComponent(grantId)}/records/${encodeURIComponent(recordId)}`,
      input,
    );
  }

  deleteRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    adminMode = false,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/grants/${encodeURIComponent(grantId)}/records/${encodeURIComponent(recordId)}`,
    );
  }

  private basePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const sub = encodeURIComponent(subscriptionId);
    const item = encodeURIComponent(itemId);

    return adminMode
      ? `${this.apiUrl}/admin/billing/subscriptions/${sub}/items/${item}/dns-manager`
      : `${this.apiUrl}/subscriptions/${sub}/items/${item}/dns-manager`;
  }
}
