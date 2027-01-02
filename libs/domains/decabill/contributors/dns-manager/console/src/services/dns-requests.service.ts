import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type { DnsChange, DnsChangeResults, DnsRequest, DnsValues } from '../types/dns-requests.types';

import { DnsDomainsService } from './dns-domains.service';
import { DnsHostService } from './dns-host.service';
import { DnsManagerService } from './dns-manager.service';

type RecordRequest = Extract<DnsRequest, { kind: 'records' }>;
type RecordChange = Extract<DnsChange, { target: unknown }>;

/** Sends what the state asks for to the right address. */
@Injectable()
export class DnsRequestsService {
  private readonly manager = inject(DnsManagerService);
  private readonly domains = inject(DnsDomainsService);
  private readonly host = inject(DnsHostService);

  load(request: DnsRequest): Observable<DnsValues[keyof DnsValues]> {
    switch (request.kind) {
      case 'overview':
        return this.manager.overview(request.service.subscriptionId, request.service.itemId, request.adminMode);
      case 'domains':
        return this.domains.list();
      case 'domain':
        return request.adminMode ? this.domains.getAsAdmin(request.domainId) : this.domains.get(request.domainId);
      case 'records':
        return this.loadRecords(request);
      case 'assignable':
        return this.domains.assignableServices(request.domainId, request.adminMode);
      case 'accounts':
        return this.host.listAccounts();
      case 'accountZones':
        return this.host.listAccountZones(request.accountId);
      case 'zones':
        return this.host.listZones();
    }
  }

  change(change: DnsChange): Observable<DnsChangeResults[keyof DnsChangeResults]> {
    switch (change.kind) {
      case 'claimSubdomain':
      case 'suggestSubdomain':
      case 'addZone':
      case 'createGrant':
      case 'updateGrantAccess':
      case 'removeGrant':
        return this.changeService(change);
      case 'assignDomain':
        return this.domains.assign(change.domainId, change.service, change.adminMode);
      case 'unassignDomain':
        return this.domains.unassign(change.domainId, change.grantId, change.adminMode);
      case 'createDomain':
        return this.domains.create(change.name, change.dnsAccountId);
      case 'verifyDomain':
        return change.adminMode ? this.host.verifyZone(change.domainId) : this.domains.verify(change.domainId);
      case 'deleteDomain':
        return this.domains.delete(change.domainId);
      default:
        return this.changeRecord(change);
    }
  }

  private changeService(
    change: Extract<
      DnsChange,
      {
        kind: 'claimSubdomain' | 'suggestSubdomain' | 'addZone' | 'createGrant' | 'updateGrantAccess' | 'removeGrant';
      }
    >,
  ): Observable<DnsChangeResults[keyof DnsChangeResults]> {
    const { subscriptionId, itemId } = change.service;

    switch (change.kind) {
      case 'claimSubdomain':
        return this.manager.claimSubdomain(subscriptionId, itemId, { zoneId: change.zoneId, label: change.label });
      case 'suggestSubdomain':
        return this.manager.suggestSubdomain(subscriptionId, itemId, change.zoneId);
      case 'addZone':
        return this.manager.addCustomerZone(
          subscriptionId,
          itemId,
          { name: change.name, dnsAccountId: change.dnsAccountId },
          change.adminMode,
        );
      case 'createGrant':
        return this.manager.createGrant(subscriptionId, itemId, {
          zoneId: change.zoneId,
          label: change.label,
          access: change.access,
        });
      case 'updateGrantAccess':
        return this.manager.updateGrantAccess(subscriptionId, itemId, change.grantId, change.access);
      case 'removeGrant':
        return this.manager.removeGrant(subscriptionId, itemId, change.grantId, change.adminMode);
    }
  }

  private loadRecords({ target }: RecordRequest): Observable<DnsValues['records']> {
    return target.kind === 'grant'
      ? this.manager.listRecords(target.subscriptionId, target.itemId, target.grantId, target.adminMode)
      : this.domains.listRecords(target.domainId, target.adminMode);
  }

  private changeRecord(change: RecordChange): Observable<DnsChangeResults['createRecord' | 'deleteRecord']> {
    const { target } = change;

    if (target.kind === 'grant') {
      const { subscriptionId, itemId, grantId, adminMode } = target;

      switch (change.kind) {
        case 'createRecord':
          return this.manager.createRecord(subscriptionId, itemId, grantId, change.input, adminMode);
        case 'updateRecord':
          return this.manager.updateRecord(subscriptionId, itemId, grantId, change.recordId, change.input, adminMode);
        case 'deleteRecord':
          return this.manager.deleteRecord(subscriptionId, itemId, grantId, change.recordId, adminMode);
      }
    }

    switch (change.kind) {
      case 'createRecord':
        return this.domains.createRecord(target.domainId, change.input, target.adminMode);
      case 'updateRecord':
        return this.domains.updateRecord(target.domainId, change.recordId, change.input, target.adminMode);
      case 'deleteRecord':
        return this.domains.deleteRecord(target.domainId, change.recordId, target.adminMode);
    }
  }
}
