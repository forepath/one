import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { DnsGrantAccess } from '@forepath/decabill/frontend/data-access-billing-console';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { DnsAdminZone, DnsAssignableService, DnsDomainDetail, DnsDomainList } from './dns-domains.types';
import type { DnsRecord, DnsRecordInput } from './dns-manager.types';

/** Domains across services: customer (`dns:read` / `dns:write`) or admin mode (`dns:admin`, any zone of the tenant). */
@Injectable({ providedIn: 'root' })
export class DnsDomainsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private zones(adminMode = false): string {
    const api = this.environment.billing.urls.restApi;

    return `${api}${adminMode ? '/admin/billing' : ''}/contributor/addon/dns-manager/zones`;
  }

  private zone(id: string, adminMode = false): string {
    return `${this.zones(adminMode)}/${encodeURIComponent(id)}`;
  }

  list(): Observable<DnsDomainList> {
    return this.http.get<DnsDomainList>(this.zones());
  }

  get(id: string): Observable<DnsDomainDetail> {
    return this.http.get<DnsDomainDetail>(this.zone(id));
  }

  getAsAdmin(id: string): Observable<DnsAdminZone> {
    return this.http.get<DnsAdminZone>(this.zone(id, true));
  }

  /** Without an account: a new zone at the operator's DNS. With one: connects the existing zone or creates it there. */
  create(name: string, dnsAccountId?: string | null): Observable<DnsDomainDetail> {
    return this.http.post<DnsDomainDetail>(this.zones(), { name, ...(dnsAccountId ? { dnsAccountId } : {}) });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(this.zone(id));
  }

  verify(id: string): Observable<DnsDomainDetail> {
    return this.http.post<DnsDomainDetail>(`${this.zone(id)}/verify`, {});
  }

  assignableServices(id: string, adminMode = false): Observable<DnsAssignableService[]> {
    return this.http.get<DnsAssignableService[]>(`${this.zone(id, adminMode)}/assignable-services`);
  }

  assign(
    id: string,
    service: { subscriptionId: string; itemId: string; access?: DnsGrantAccess },
    adminMode = false,
  ): Observable<DnsDomainDetail> {
    return this.http.post<DnsDomainDetail>(`${this.zone(id, adminMode)}/services`, service);
  }

  unassign(id: string, grantId: string, adminMode = false): Observable<void> {
    return this.http.delete<void>(`${this.zone(id, adminMode)}/services/${encodeURIComponent(grantId)}`);
  }

  listRecords(id: string, adminMode = false): Observable<DnsRecord[]> {
    return this.http.get<DnsRecord[]>(`${this.zone(id, adminMode)}/records`);
  }

  createRecord(id: string, input: DnsRecordInput, adminMode = false): Observable<DnsRecord> {
    return this.http.post<DnsRecord>(`${this.zone(id, adminMode)}/records`, input);
  }

  updateRecord(id: string, recordId: string, input: DnsRecordInput, adminMode = false): Observable<DnsRecord> {
    return this.http.put<DnsRecord>(`${this.zone(id, adminMode)}/records/${encodeURIComponent(recordId)}`, input);
  }

  deleteRecord(id: string, recordId: string, adminMode = false): Observable<void> {
    return this.http.delete<void>(`${this.zone(id, adminMode)}/records/${encodeURIComponent(recordId)}`);
  }
}
