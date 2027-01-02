import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type { DomainChange, DomainChangeResults, DomainRequest, DomainValues } from '../types/domain-requests.types';

import { DomainContactsService } from './domain-contacts.service';
import { DomainHostService } from './domain-host.service';
import { DomainOrdersService } from './domain-orders.service';
import { RegisteredDomainsService } from './registered-domains.service';

/** Sends what the state asks for to the right address. */
@Injectable()
export class DomainRequestsService {
  private readonly domains = inject(RegisteredDomainsService);
  private readonly contacts = inject(DomainContactsService);
  private readonly orders = inject(DomainOrdersService);
  private readonly host = inject(DomainHostService);

  load(request: DomainRequest): Observable<DomainValues[keyof DomainValues]> {
    switch (request.kind) {
      case 'domains':
        return this.domains.list(request.params, request.adminMode);
      case 'domain':
        return this.domains.get(request.target, request.adminMode);
      case 'operations':
        return this.domains.listOperations(request.domainId, request.adminMode);
      case 'contacts':
        return this.contacts.list(request.adminMode);
      case 'customerContacts':
        return this.contacts.list(true);
      case 'plans':
        return this.orders.listPlans();
      case 'profile':
        return this.host.getProfile();
      case 'orderChoices':
        return this.orders.getChoices(request.plan);
      case 'checks':
        return this.orders.check(request.planId, request.names, request.accountId);
      case 'connectable':
        return this.orders.listConnectable(request.accountId);
    }
  }

  change(change: DomainChange): Observable<DomainChangeResults[keyof DomainChangeResults]> {
    switch (change.kind) {
      case 'resendVerification':
        return this.domains.resendVerification(change.domainId, change.adminMode);
      case 'revealAuthCode':
        return this.domains.revealAuthCode(change.domainId, change.proof);
      case 'saveContact':
        return this.contacts.save(change.contactId, change.input);
      case 'deleteContact':
        return this.contacts.delete(change.contactId);
      case 'sendContact':
        return this.contacts.sendToRegistrars(change.contactId);
      default:
        return this.domains.update(change.domainId, change, change.adminMode);
    }
  }
}
