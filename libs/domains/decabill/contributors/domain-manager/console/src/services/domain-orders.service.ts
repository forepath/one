import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { forkJoin, type Observable, of } from 'rxjs';

import type { DomainCheck, DomainPlan, DomainTld } from '../types/domain-manager.types';
import type { DomainOrderChoices, DomainOrderPlan } from '../types/domain-order.types';
import { domainManagerUrl } from '../utils/domain-urls.utils';

import { DomainContactsService } from './domain-contacts.service';
import { DomainHostService } from './domain-host.service';

/** What can be ordered: plans, their endings and free names. */
@Injectable()
export class DomainOrdersService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);
  private readonly contacts = inject(DomainContactsService);
  private readonly host = inject(DomainHostService);

  listPlans(): Observable<DomainPlan[]> {
    return this.http.get<DomainPlan[]>(domainManagerUrl(this.apiUrl, 'plans'));
  }

  /** Everything that the domain step offers. Own accounts are only asked for if the plan allows them. */
  getChoices(plan: DomainOrderPlan): Observable<DomainOrderChoices> {
    const { id, serviceTypeId, customerCloudAccountMode, customerDnsAccountMode } = plan;

    return forkJoin({
      contacts: this.contacts.list(),
      tlds: this.http.get<DomainTld[]>(domainManagerUrl(this.apiUrl, `plans/${encodeURIComponent(id)}/tlds`)),
      accounts:
        serviceTypeId && (customerCloudAccountMode ?? 'prohibited') !== 'prohibited'
          ? this.host.listAccountChoices(serviceTypeId)
          : of([]),
      dnsAccounts: (customerDnsAccountMode ?? 'prohibited') !== 'prohibited' ? this.host.listDnsAccounts() : of([]),
    });
  }

  check(planId: string, names: string[], accountId: string | null): Observable<DomainCheck[]> {
    return this.http.post<DomainCheck[]>(domainManagerUrl(this.apiUrl, 'check'), {
      planId,
      names,
      ...(accountId ? { customerCloudAccountId: accountId } : {}),
    });
  }

  /** Domains in an own registrar account that can be connected. */
  listConnectable(accountId: string): Observable<Array<{ name: string }>> {
    return this.http.get<Array<{ name: string }>>(
      domainManagerUrl(this.apiUrl, `accounts/${encodeURIComponent(accountId)}/domains`),
    );
  }
}
