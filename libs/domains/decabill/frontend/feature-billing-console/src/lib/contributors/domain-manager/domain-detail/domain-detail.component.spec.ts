import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import type { RegisteredDomain } from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';

import { DomainDetailComponent } from './domain-detail.component';

const ALL = {
  contacts: true,
  nameservers: true,
  dnssec: true,
  transferLock: true,
  privacy: true,
  authCode: true,
  autoRenewControl: true,
  retry: false,
  renew: true,
  resendVerification: false,
};
const base = {
  id: 'd1',
  userId: 'u1',
  subscriptionId: 's1',
  subscriptionItemId: 'i1',
  name: 'example.com',
  displayName: 'example.com',
  tld: 'com',
  action: 'register',
  status: 'active',
  errorCode: null,
  registrar: { id: 'opensrs', name: 'OpenSRS' },
  ownAccount: false,
  expiresAt: '2027-12-30T00:00:00.000Z',
  renewsAt: '2027-12-16T00:00:00.000Z',
  contractEndedAt: null,
  suspended: false,
  nameserverMode: 'zone',
  nameservers: ['ns1.x.example', 'ns2.x.example'],
  zone: { id: 'z1', state: 'ready', nameservers: ['ns1.x.example', 'ns2.x.example'] },
  transferLock: true,
  privacy: true,
  dnssec: { enabled: false, dsRecords: [] },
  contacts: { owner: 'c1', admin: null, tech: null, billing: null },
  ownerVerificationPending: false,
  capabilities: ALL,
  lastSyncedAt: null,
  createdAt: '2026-12-30T00:00:00.000Z',
} as RegisteredDomain;

describe('DomainDetailComponent', () => {
  let service: Record<string, jest.Mock>;
  const notify = { success: jest.fn(), error: jest.fn() };

  function create(more: Partial<RegisteredDomain> = {}, adminMode = false) {
    const domain = { ...base, ...more };

    service = {
      get: jest.fn(() => of(domain)),
      operations: jest.fn(() => of([])),
      contacts: jest.fn(() => of([{ id: 'c1', userId: 'u1', firstName: 'A', lastName: 'B', type: 'person' }])),
      setNameservers: jest.fn(() => of(domain)),
      setDnssec: jest.fn(() => of(domain)),
      setSwitch: jest.fn(() => throwError(() => new Error('no'))),
      run: jest.fn(() => of(domain)),
      retry: jest.fn(() => of(domain)),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RegisteredDomainsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(DomainDetailComponent);

    fixture.componentRef.setInput('domainId', 'd1');
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.detectChanges();
    fixture.detectChanges();

    const has = (id: string) => !!fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

    return { component: fixture.componentInstance, fixture, has };
  }

  beforeEach(() => jest.clearAllMocks());

  it('offers only what the registrar can do', () => {
    const all = create();

    expect(['domain-renew', 'domain-lock', 'domain-privacy', 'domain-dnssec', 'domain-auth-code'].every(all.has)).toBe(
      true,
    );

    const none = create({
      capabilities: { ...ALL, transferLock: false, authCode: false, nameservers: false, renew: false },
    });

    expect(['domain-renew', 'domain-auth-code', 'domain-nameservers-edit'].some(none.has)).toBe(false);
  });

  it.each([false, true])('names the domain first (administration: %s)', (adminMode) => {
    const text = (more: Partial<RegisteredDomain>) =>
      create(more, adminMode).fixture.nativeElement.querySelector('[data-testid="domain-details"]').textContent;

    expect(create({}, adminMode).component.detailItems()[0]).toMatchObject({ value: 'example.com', hint: null });
    expect(text({ name: 'xn--mller-kva.example', displayName: 'müller.example' })).toMatch(
      /Domain\s*müller\.example\s*xn--mller-kva\.example/,
    );
  });

  it('never offers the transfer code to staff', () => {
    expect(create({}, true).has('domain-auth-code')).toBe(false);
  });

  it('names the nameservers a transfer waits for', () => {
    const { component } = create({ status: 'pending', errorCode: 'nameservers_required' });

    expect(component.problem()).toContain('ns1.x.example, ns2.x.example');
  });

  it('switches DNSSEC on directly for the zone here and asks for the keys of others', () => {
    const own = create();

    own.component.setDnssec(true);
    expect(service['setDnssec']).toHaveBeenCalledWith('d1', { enabled: true }, false);

    const external = create({ nameserverMode: 'external' });

    external.component.setDnssec(true);
    expect(service['setDnssec']).not.toHaveBeenCalled();
    expect(external.component.dnssecOpen()).toBe(true);
    expect(external.component.dsRecord()).toBeNull();
    external.component.setDs({ keyTag: '1', digest: 'zz' });
    expect(external.component.dsRecord()).toBeNull();
    external.component.setDs({ digest: 'ab'.repeat(32) });
    expect(external.component.dsRecord()).toMatchObject({ keyTag: 1, algorithm: 13, digestType: 2 });
  });

  it('asks before what cannot be undone', () => {
    const { component } = create();

    component.setDnssec(false);
    expect(service['setDnssec']).not.toHaveBeenCalled();
    component.confirm();
    expect(service['setDnssec']).toHaveBeenCalledWith('d1', { enabled: false }, false);

    component.ask('renew');
    expect(service['run']).not.toHaveBeenCalled();
    component.confirm();
    expect(service['run']).toHaveBeenCalledWith('d1', 'renew', false);
  });

  it('reports a refused switch and needs a code to retry a transfer', () => {
    const { component } = create({ status: 'failed', action: 'transfer' });

    component.setSwitch('lock', false);
    expect(notify.error).toHaveBeenCalled();

    component.openRetry();
    component.saveRetry();
    expect(service['retry']).not.toHaveBeenCalled();
    component.retryAuthCode.set(' code ');
    component.saveRetry();
    expect(service['retry']).toHaveBeenCalledWith('d1', { authCode: 'code', ownerContactId: 'c1' }, false);
  });
});
