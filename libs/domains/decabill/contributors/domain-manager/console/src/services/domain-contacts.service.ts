import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { catchError, concatMap, from, map, mergeMap, type Observable, of, toArray } from 'rxjs';

import { DOMAIN_LIST_LIMIT } from '../constants/domain-manager.constants';
import type { DomainContact, DomainContactInput, RegisteredDomain } from '../types/domain-manager.types';
import { domainManagerUrl } from '../utils/domain-urls.utils';

import { RegisteredDomainsService } from './registered-domains.service';

/** Contacts of domains. Administrators only read them. */
@Injectable()
export class DomainContactsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);
  private readonly domains = inject(RegisteredDomainsService);

  list(adminMode = false): Observable<DomainContact[]> {
    return this.http.get<DomainContact[]>(domainManagerUrl(this.apiUrl, 'contacts', adminMode));
  }

  save(contactId: string | null, input: DomainContactInput): Observable<DomainContact> {
    return contactId
      ? this.http.put<DomainContact>(this.contactUrl(contactId), input)
      : this.http.post<DomainContact>(domainManagerUrl(this.apiUrl, 'contacts'), input);
  }

  delete(contactId: string): Observable<void> {
    return this.http.delete<void>(this.contactUrl(contactId));
  }

  /**
   * Sends the stored details of a contact to the registrar of every domain that uses it, one after the other.
   * Answers with the domains whose registrar did not accept them.
   */
  sendToRegistrars(contactId: string): Observable<string[]> {
    return this.domains.list({ limit: DOMAIN_LIST_LIMIT }).pipe(
      map(({ items }) =>
        items.filter(
          ({ capabilities, contacts }) => capabilities.contacts && Object.values(contacts).includes(contactId),
        ),
      ),
      mergeMap((domains) => from(domains)),
      concatMap((domain) => this.sendToRegistrar(domain, contactId)),
      toArray(),
      map((results) => results.filter((name): name is string => name !== null)),
    );
  }

  private sendToRegistrar(domain: RegisteredDomain, contactId: string): Observable<string | null> {
    const { owner, admin, tech, billing } = domain.contacts;
    const roles = {
      ownerContactId: owner ?? contactId,
      adminContactId: admin,
      techContactId: tech,
      billingContactId: billing,
    };

    return this.domains.update(domain.id, { kind: 'setContacts', roles }, false).pipe(
      map(() => null),
      catchError(() => of(domain.displayName)),
    );
  }

  private contactUrl(contactId: string): string {
    return domainManagerUrl(this.apiUrl, `contacts/${encodeURIComponent(contactId)}`);
  }
}
