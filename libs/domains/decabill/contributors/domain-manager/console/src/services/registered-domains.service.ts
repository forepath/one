import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type {
  DomainListParams,
  DomainOperation,
  RegisteredDomain,
  RegisteredDomainList,
} from '../types/domain-manager.types';
import type { DomainStepUp, DomainTarget, DomainUpdate } from '../types/domain-requests.types';
import { domainManagerUrl } from '../utils/domain-urls.utils';

/** Registered domains: customer endpoints, or those of administrators with `adminMode`. */
@Injectable()
export class RegisteredDomainsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  list(params: DomainListParams, adminMode = false): Observable<RegisteredDomainList> {
    let query = new HttpParams();

    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') query = query.set(key, String(value));
    }

    return this.http.get<RegisteredDomainList>(domainManagerUrl(this.apiUrl, 'domains', adminMode), {
      params: query,
    });
  }

  get({ kind, id }: DomainTarget, adminMode: boolean): Observable<RegisteredDomain> {
    return this.http.get<RegisteredDomain>(
      kind === 'domain'
        ? this.domainUrl(id, '', adminMode)
        : domainManagerUrl(this.apiUrl, `subscriptions/${encodeURIComponent(id)}/domain`, adminMode),
    );
  }

  listOperations(id: string, adminMode: boolean): Observable<DomainOperation[]> {
    return this.http.get<DomainOperation[]>(this.domainUrl(id, 'operations', adminMode));
  }

  update(id: string, update: DomainUpdate, adminMode: boolean): Observable<RegisteredDomain> {
    switch (update.kind) {
      case 'setNameservers':
        return this.http.put<RegisteredDomain>(this.domainUrl(id, 'nameservers', adminMode), update.input);
      case 'setSwitch':
        return this.http.put<RegisteredDomain>(this.domainUrl(id, update.setting, adminMode), {
          enabled: update.enabled,
        });
      case 'setDnssec':
        return this.http.put<RegisteredDomain>(this.domainUrl(id, 'dnssec', adminMode), update.input);
      case 'setContacts':
        return this.http.put<RegisteredDomain>(this.domainUrl(id, 'contacts', adminMode), update.roles);
      case 'retry':
        return this.http.post<RegisteredDomain>(this.domainUrl(id, 'retry', adminMode), update.input);
      case 'renew':
      case 'refresh':
        return this.http.post<RegisteredDomain>(this.domainUrl(id, update.kind, adminMode), {});
    }
  }

  resendVerification(id: string, adminMode: boolean): Observable<void> {
    return this.http.post<void>(this.domainUrl(id, 'verification-email', adminMode), {});
  }

  /** The transfer code is only for the customer, never for staff. */
  revealAuthCode(id: string, proof: DomainStepUp): Observable<{ authCode: string }> {
    return this.http.post<{ authCode: string }>(this.domainUrl(id, 'auth-code', false), proof);
  }

  private domainUrl(id: string, action: string, adminMode: boolean): string {
    return domainManagerUrl(this.apiUrl, `domains/${encodeURIComponent(id)}${action ? `/${action}` : ''}`, adminMode);
  }
}
