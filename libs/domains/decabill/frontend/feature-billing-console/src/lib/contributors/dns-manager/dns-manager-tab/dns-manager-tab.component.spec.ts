import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { AdminDnsZonesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { DnsManagerService } from '../dns-manager.service';

import {
  DnsManagerTabComponent,
  dnsAddKinds,
  dnsRecordTypesForGrant,
  emptyDnsRecordForm,
  toDnsRecordInput,
} from './dns-manager-tab.component';

describe('DNS Manager tab helpers', () => {
  it('sends priorities only for MX / SRV and proxying only for proxiable types', () => {
    expect(
      toDnsRecordInput({ ...emptyDnsRecordForm(), type: 'MX', name: ' ', content: ' mail.example.com ', priority: 10 }),
    ).toEqual({
      type: 'MX',
      name: '@',
      content: 'mail.example.com',
      ttl: 1,
      priority: 10,
    });
    expect(
      toDnsRecordInput({
        ...emptyDnsRecordForm(),
        type: 'A',
        name: 'www',
        content: '1.2.3.4',
        proxied: true,
        priority: 5,
      }),
    ).toEqual({
      type: 'A',
      name: 'www',
      content: '1.2.3.4',
      ttl: 1,
      proxied: true,
    });
    expect(toDnsRecordInput({ ...emptyDnsRecordForm(), type: 'TXT', content: 'x', ttl: '300' as never })).toEqual({
      type: 'TXT',
      name: '@',
      content: 'x',
      ttl: 300,
    });
  });

  it('hides NS for subdomain grants', () => {
    const types = ['A', 'NS', 'TXT'];

    expect(dnsRecordTypesForGrant({ scope: 'subdomain' } as never, types)).toEqual(['A', 'TXT']);
    expect(dnsRecordTypesForGrant({ scope: 'zone' } as never, types)).toEqual(types);
  });

  it('offers one add flow with the kinds the user may add', () => {
    expect(dnsAddKinds({ adminMode: false, canClaimSubdomain: true, canAddOwnDomain: true })).toEqual([
      'subdomain',
      'own',
    ]);
    expect(dnsAddKinds({ adminMode: false, canClaimSubdomain: false, canAddOwnDomain: false })).toEqual([]);
    expect(dnsAddKinds({ adminMode: true, canClaimSubdomain: true, canAddOwnDomain: true })).toEqual(['own', 'grant']);
  });
});

describe('DnsManagerTabComponent feedback', () => {
  let service: Record<string, jest.Mock>;
  let notify: Record<'success' | 'error' | 'info' | 'warning' | 'result' | 'notify', jest.Mock>;
  let component: DnsManagerTabComponent;

  beforeEach(() => {
    service = {
      overview: jest.fn(() => of({ grants: [] })),
      updateGrantAccess: jest.fn(() => throwError(() => new Error('Access denied'))),
      claimSubdomain: jest.fn(() => throwError(() => new Error('Name taken'))),
      removeGrant: jest.fn(() => of(undefined)),
    };
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DnsManagerService, useValue: service },
        { provide: AdminDnsZonesService, useValue: { listZones: jest.fn(() => of([])) } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new DnsManagerTabComponent());
    component.subscriptionId = 'sub-1';
    component.itemId = 'item-1';
    component.adminMode = true;
    component.overview.set({ grants: [{ id: 'g1', access: 'write', origin: 'admin', root: 'example.com' }] } as never);
  });

  it('toasts a failed access toggle (no dialog open)', () => {
    component.toggleAccess();

    expect(notify.error).toHaveBeenCalledWith('Access denied');
    expect(component.mutationError()).toBeNull();
  });

  it('keeps a failed claim inline in the open dialog and toasts a removed zone', () => {
    component.addDomainOpen.set(true);
    component.claimZoneId = 'z1';
    component.claimLabelText = 'shop';
    component.submitClaim();

    expect(component.mutationError()).toBe('Name taken');
    expect(notify.error).not.toHaveBeenCalled();

    component.addDomainOpen.set(false);
    component.confirmRemoveGrant();
    expect(notify.success).toHaveBeenCalledWith('Zone removed from this service.');
  });
});
