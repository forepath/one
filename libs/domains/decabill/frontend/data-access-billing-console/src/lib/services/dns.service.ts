import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  CreateDnsZoneInput,
  DnsGrant,
  DnsGrantAccess,
  DnsManagerOverview,
  DnsProviderSummary,
  DnsRecord,
  DnsRecordInput,
  DnsSubdomainSuggestion,
  DnsZone,
  DnsZoneKind,
  DnsPlanZoneOffer,
  DnsZonePlanOffer,
  UpdateDnsZoneInput,
} from '../types/dns.types';

/** Maps API errors (Nest `message` string or list) onto one line. */
export function normalizeDnsError(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const body = (error as { error?: { message?: unknown } }).error;
    const message = body?.message;

    if (Array.isArray(message)) return message.join(', ');

    if (typeof message === 'string') return message;
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return 'An unexpected error occurred';
}

/** Zone administration (`/admin/billing/dns`, scope `dns:admin`). */
@Injectable({ providedIn: 'root' })
export class AdminDnsZonesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/dns`;
  }

  listProviders(): Observable<DnsProviderSummary[]> {
    return this.http.get<DnsProviderSummary[]>(`${this.baseUrl}/providers`);
  }

  listZones(filter: { kind?: DnsZoneKind; search?: string } = {}): Observable<DnsZone[]> {
    let params = new HttpParams();

    if (filter.kind) params = params.set('kind', filter.kind);

    if (filter.search?.trim()) params = params.set('search', filter.search.trim());

    return this.http.get<DnsZone[]>(`${this.baseUrl}/zones`, { params });
  }

  createZone(input: CreateDnsZoneInput): Observable<DnsZone> {
    return this.http.post<DnsZone>(`${this.baseUrl}/zones`, input);
  }

  updateZone(id: string, input: UpdateDnsZoneInput): Observable<DnsZone> {
    return this.http.post<DnsZone>(`${this.baseUrl}/zones/${encodeURIComponent(id)}`, input);
  }

  verifyZone(id: string): Observable<DnsZone> {
    return this.http.post<DnsZone>(`${this.baseUrl}/zones/${encodeURIComponent(id)}/verify`, {});
  }

  deleteZone(id: string, deleteAtProvider = false): Observable<void> {
    const params = deleteAtProvider ? new HttpParams().set('deleteAtProvider', 'true') : undefined;

    return this.http.delete<void>(`${this.baseUrl}/zones/${encodeURIComponent(id)}`, { params });
  }

  getPlanOffers(id: string): Observable<DnsZonePlanOffer[]> {
    return this.http.get<DnsZonePlanOffer[]>(`${this.baseUrl}/zones/${encodeURIComponent(id)}/plans`);
  }

  setPlanOffers(id: string, offers: DnsZonePlanOffer[]): Observable<DnsZonePlanOffer[]> {
    return this.http.put<DnsZonePlanOffer[]>(`${this.baseUrl}/zones/${encodeURIComponent(id)}/plans`, {
      offers: offers.map((offer) => ({ planId: offer.planId, labelMode: offer.labelMode })),
    });
  }

  getPlanZoneOffers(planId: string): Observable<DnsPlanZoneOffer[]> {
    return this.http.get<DnsPlanZoneOffer[]>(`${this.baseUrl}/plans/${encodeURIComponent(planId)}/zones`);
  }

  setPlanZoneOffers(planId: string, offers: DnsPlanZoneOffer[]): Observable<DnsPlanZoneOffer[]> {
    return this.http.put<DnsPlanZoneOffer[]>(`${this.baseUrl}/plans/${encodeURIComponent(planId)}/zones`, {
      offers: offers.map((offer) => ({ zoneId: offer.zoneId, labelMode: offer.labelMode })),
    });
  }
}

/** DNS Manager add-on of a service: customer (`dns:read` / `dns:write`) or admin mode (`dns:admin`). */
@Injectable({ providedIn: 'root' })
export class DnsManagerService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private basePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const api = this.environment.billing.urls.restApi;
    const sub = encodeURIComponent(subscriptionId);
    const item = encodeURIComponent(itemId);

    return adminMode
      ? `${api}/admin/billing/subscriptions/${sub}/items/${item}/dns-manager`
      : `${api}/subscriptions/${sub}/items/${item}/dns-manager`;
  }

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

  addCustomerZone(subscriptionId: string, itemId: string, name: string, adminMode = false): Observable<DnsGrant> {
    return this.http.post<DnsGrant>(`${this.basePath(subscriptionId, itemId, adminMode)}/zones`, { name });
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
}
