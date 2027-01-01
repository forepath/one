import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { AdminDnsZonesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { DnsDomainsService } from '../dns-domains.service';
import { dnsGrantDetailItems } from '../dns-domains.util';
import { DnsManagerService } from '../dns-manager.service';

import { DnsManagerTabComponent, dnsAddKinds } from './dns-manager-tab.component';

describe('DNS Manager tab helpers', () => {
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
  let domains: Record<string, jest.Mock>;
  let component: DnsManagerTabComponent;

  beforeEach(() => {
    service = {
      overview: jest.fn(() => of({ grants: [] })),
      updateGrantAccess: jest.fn(() => throwError(() => new Error('Access denied'))),
      claimSubdomain: jest.fn(() => throwError(() => new Error('Name taken'))),
      removeGrant: jest.fn(() => of(undefined)),
    };
    domains = { assign: jest.fn(() => of({ id: 'z9' })) };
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
        { provide: DnsDomainsService, useValue: domains },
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

  it('lists the facts of the selected domain, for subdomains the zone instead of nameservers', () => {
    const zone = {
      id: 'z1',
      name: 'example.com',
      nameservers: ['ns1.example', 'ns2.example'],
      providerName: 'Cloudflare',
      inCustomerAccount: false,
      lastVerifiedAt: null,
    };
    const facts = (grant: object, adminMode: boolean) =>
      dnsGrantDetailItems(
        { createdAt: '2026-12-01T00:00:00.000Z', origin: 'admin', zone, ...grant } as never,
        50,
        adminMode,
      );
    const keys = (items: ReturnType<typeof facts>) => items.map(({ key }) => key);
    const own = facts({ scope: 'zone' }, false);

    expect(keys(own)).toEqual(['nameservers', 'hosting', 'recordQuota', 'lastVerified', 'created']);
    expect(own[0].value).toBe('ns1.example, ns2.example');
    expect(own[4].hint).toBeUndefined();

    const subdomain = facts({ scope: 'subdomain' }, false);

    expect(keys(subdomain)).toEqual(['hosting', 'parentZone', 'recordQuota', 'created']);
    expect(subdomain[3].hint).toBe('By our team');
    expect(keys(facts({ scope: 'zone' }, true))).toEqual([
      'nameservers',
      'provider',
      'recordQuota',
      'lastVerified',
      'created',
    ]);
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

  it('assigns an existing domain instead of adding it again and selects it afterwards', () => {
    const grant = { id: 'g9', scope: 'zone', root: 'shop.example', zone: { id: 'z9', status: 'active' } };

    service['overview'].mockReturnValue(of({ grants: [{ id: 'g1', scope: 'zone', zone: { id: 'z1' } }, grant] }));
    service['addCustomerZone'] = jest.fn();
    component.adminMode = false;
    component.ownDomain.set({ kind: 'existing', domainId: 'z9' });
    component.submitOwnDomain();

    expect(domains['assign']).toHaveBeenCalledWith('z9', { subscriptionId: 'sub-1', itemId: 'item-1' }, false);
    expect(service['addCustomerZone']).not.toHaveBeenCalled();
    expect(component.selectedGrantId()).toBe('g9');
  });

  it('adds a domain in the chosen DNS account', () => {
    const value = { kind: 'new' as const, name: 'shop.example', dnsAccountId: 'acc-1' };

    service['addCustomerZone'] = jest.fn(() => of({ id: 'g2', zone: { status: 'active' } }));
    component.adminMode = false;
    component.ownDomain.set(value);
    component.submitOwnDomain();

    expect(service['addCustomerZone']).toHaveBeenCalledWith('sub-1', 'item-1', value, false);
    expect(notify.success).toHaveBeenCalledWith('Domain added.');
  });

  it('follows the plan for own domains: account mode and the add-on option are independent', () => {
    const set = (allowCustomerZones: boolean, dnsAccountMode: string, availableDomains: unknown[] = []) =>
      component.overview.set({
        grants: [],
        offers: [],
        limits: { allowCustomerZones },
        dnsAccountMode,
        availableDomains,
      } as never);

    component.adminMode = false;
    set(false, 'prohibited');
    expect(component.canAddOwnDomain()).toBe(false);
    set(false, 'prohibited', [{ id: 'z', name: 'a.example' }]);
    expect(component.canAddOwnDomain()).toBe(true);
    set(true, 'required');
    expect([component.operatorDomainsAllowed(), component.accountDomainsAllowed()]).toEqual([false, true]);
    set(true, 'optional');
    expect([component.operatorDomainsAllowed(), component.accountDomainsAllowed()]).toEqual([true, true]);
  });
});
