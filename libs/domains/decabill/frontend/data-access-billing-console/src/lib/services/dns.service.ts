import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  CreateDnsZoneInput,
  DnsProviderSummary,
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

  listZones(filter: { kind?: DnsZoneKind; search?: string; ownerUserId?: string } = {}): Observable<DnsZone[]> {
    let params = new HttpParams();

    if (filter.kind) params = params.set('kind', filter.kind);

    if (filter.search?.trim()) params = params.set('search', filter.search.trim());

    if (filter.ownerUserId) params = params.set('ownerUserId', filter.ownerUserId);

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
