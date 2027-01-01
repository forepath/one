import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Login2faMethod, WebAuthnAssertion } from '@forepath/identity/frontend';
import type { Observable } from 'rxjs';

import type {
  DomainCheck,
  DomainContact,
  DomainContactInput,
  DomainContactRoles,
  DomainDsRecord,
  DomainListParams,
  DomainNameserverMode,
  DomainOperation,
  DomainPlan,
  DomainTld,
  RegisteredDomain,
  RegisteredDomainList,
} from './domain-manager.types';

/** Proof that the signed-in person asks for the transfer code. */
export interface DomainStepUp {
  currentPassword?: string;
  code?: string;
  method?: Login2faMethod;
  webauthn?: WebAuthnAssertion;
}

const PATH = 'contributor/addon/domain-manager';

/** Domains, their contacts and the domain order: customer endpoints, or those of administrators with `admin`. */
@Injectable({ providedIn: 'root' })
export class RegisteredDomainsService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private url(path: string, admin = false): string {
    return `${this.environment.billing.urls.restApi}/${admin ? 'admin/billing/' : ''}${PATH}/${path}`;
  }

  private domainUrl(id: string, action: string, admin: boolean): string {
    return this.url(`domains/${encodeURIComponent(id)}${action ? `/${action}` : ''}`, admin);
  }

  list(params: DomainListParams, admin = false): Observable<RegisteredDomainList> {
    let query = new HttpParams();

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') query = query.set(key, String(value));
    }

    return this.http.get<RegisteredDomainList>(this.url('domains', admin), { params: query });
  }

  get(id: string, admin = false): Observable<RegisteredDomain> {
    return this.http.get<RegisteredDomain>(this.domainUrl(id, '', admin));
  }

  ofSubscription(subscriptionId: string, admin = false): Observable<RegisteredDomain> {
    return this.http.get<RegisteredDomain>(
      this.url(`subscriptions/${encodeURIComponent(subscriptionId)}/domain`, admin),
    );
  }

  operations(id: string, admin = false): Observable<DomainOperation[]> {
    return this.http.get<DomainOperation[]>(this.domainUrl(id, 'operations', admin));
  }

  setNameservers(
    id: string,
    input: { mode: DomainNameserverMode; nameservers?: string[] },
    admin = false,
  ): Observable<RegisteredDomain> {
    return this.http.put<RegisteredDomain>(this.domainUrl(id, 'nameservers', admin), input);
  }

  setSwitch(id: string, setting: 'lock' | 'privacy', enabled: boolean, admin = false): Observable<RegisteredDomain> {
    return this.http.put<RegisteredDomain>(this.domainUrl(id, setting, admin), { enabled });
  }

  setDnssec(
    id: string,
    input: { enabled: boolean; dsRecords?: DomainDsRecord[] },
    admin = false,
  ): Observable<RegisteredDomain> {
    return this.http.put<RegisteredDomain>(this.domainUrl(id, 'dnssec', admin), input);
  }

  setContacts(id: string, roles: DomainContactRoles, admin = false): Observable<RegisteredDomain> {
    return this.http.put<RegisteredDomain>(this.domainUrl(id, 'contacts', admin), roles);
  }

  run(id: string, action: 'renew' | 'refresh', admin = false): Observable<RegisteredDomain> {
    return this.http.post<RegisteredDomain>(this.domainUrl(id, action, admin), {});
  }

  retry(
    id: string,
    input: { authCode?: string; ownerContactId?: string },
    admin = false,
  ): Observable<RegisteredDomain> {
    return this.http.post<RegisteredDomain>(this.domainUrl(id, 'retry', admin), input);
  }

  resendVerification(id: string, admin = false): Observable<void> {
    return this.http.post<void>(this.domainUrl(id, 'verification-email', admin), {});
  }

  authCode(id: string, proof: DomainStepUp): Observable<{ authCode: string }> {
    return this.http.post<{ authCode: string }>(this.domainUrl(id, 'auth-code', false), proof);
  }

  contacts(admin = false): Observable<DomainContact[]> {
    return this.http.get<DomainContact[]>(this.url('contacts', admin));
  }

  createContact(input: DomainContactInput): Observable<DomainContact> {
    return this.http.post<DomainContact>(this.url('contacts'), input);
  }

  updateContact(id: string, input: DomainContactInput): Observable<DomainContact> {
    return this.http.put<DomainContact>(this.url(`contacts/${encodeURIComponent(id)}`), input);
  }

  deleteContact(id: string): Observable<void> {
    return this.http.delete<void>(this.url(`contacts/${encodeURIComponent(id)}`));
  }

  plans(): Observable<DomainPlan[]> {
    return this.http.get<DomainPlan[]>(this.url('plans'));
  }

  tlds(planId: string): Observable<DomainTld[]> {
    return this.http.get<DomainTld[]>(this.url(`plans/${encodeURIComponent(planId)}/tlds`));
  }

  check(planId: string, names: string[], customerCloudAccountId?: string): Observable<DomainCheck[]> {
    return this.http.post<DomainCheck[]>(this.url('check'), {
      planId,
      names,
      ...(customerCloudAccountId ? { customerCloudAccountId } : {}),
    });
  }

  /** Domains in an own registrar account that can be connected. */
  connectable(accountId: string): Observable<Array<{ name: string }>> {
    return this.http.get<Array<{ name: string }>>(this.url(`accounts/${encodeURIComponent(accountId)}/domains`));
  }
}
