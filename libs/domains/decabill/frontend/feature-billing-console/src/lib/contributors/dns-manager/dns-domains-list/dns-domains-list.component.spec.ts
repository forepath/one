import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CustomerDnsAccountsService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { DnsDomainsService } from '../dns-domains.service';
import type { DnsDomain } from '../dns-domains.types';
import { dnsDomainRemoveMessage } from '../dns-domains.util';

import { DnsDomainsListComponent, type DnsDomainsAccount } from './dns-domains-list.component';

const domain = (patch: Partial<DnsDomain>): DnsDomain => ({
  id: 'z1',
  type: 'own',
  name: 'shop.example',
  parentZone: null,
  dnsAccount: null,
  status: 'active',
  nameservers: [],
  services: [],
  writable: true,
  readOnlyReason: null,
  assignable: true,
  deletable: true,
  createdBy: 'customer',
  createdAt: '2026-12-01T00:00:00.000Z',
  lastVerifiedAt: null,
  removalAt: null,
  ...patch,
});

describe('DnsDomainsListComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: Record<string, jest.Mock>;
  const limits = (patch: object = {}) => ({
    canAdd: true,
    maxDomains: 10,
    domainCount: 1,
    accounts: { canAdd: false, maxDomains: 50, domainCount: 0 },
    ...patch,
  });
  const sub = domain({
    id: 'g1',
    type: 'subdomain',
    name: 'demo.spirde.com',
    parentZone: 'spirde.com',
    deletable: false,
  });

  function create(account: DnsDomainsAccount | null = null) {
    const fixture = TestBed.createComponent(DnsDomainsListComponent);

    fixture.componentRef.setInput('account', account);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    service = {
      list: jest.fn(() => of({ domains: [domain({}), sub], limits: limits() })),
      create: jest.fn(() => of({ id: 'z2', status: 'pending' })),
      delete: jest.fn(() => of(undefined)),
      verify: jest.fn(() => of({ status: 'active' })),
    };
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn() };
    TestBed.configureTestingModule({
      imports: [DnsDomainsListComponent],
      providers: [
        provideRouter([]),
        { provide: DnsDomainsService, useValue: service },
        { provide: NotifyService, useValue: notify },
        { provide: CustomerDnsAccountsService, useValue: { list: jest.fn(() => of({ items: [], total: 0 })) } },
      ],
    });
  });

  it('lists own domains and subdomains, marks the parent zone and filters by type', () => {
    const fixture = create();

    expect(fixture.nativeElement.textContent).toContain('Subdomain of spirde.com');
    fixture.componentInstance.typeFilter.set('subdomain');
    expect(fixture.componentInstance.domains().map((row) => row.id)).toEqual(['g1']);
    expect(fixture.componentInstance.rowMenu(sub).map((item) => item.id)).toEqual(['open', 'copy', 'copy-id']);
    expect(fixture.componentInstance.rowMenu(domain({})).map((item) => item.id)).toContain('delete');
  });

  it('offers adding only within the limits; own DNS accounts have their own', () => {
    service['list'].mockReturnValue(of({ domains: [], limits: limits({ domainCount: 10 }) }));
    let page = create().componentInstance;

    expect([page.canAdd(), page.operatorFull()]).toEqual([false, true]);
    service['list'].mockReturnValue(
      of({
        domains: [],
        limits: limits({ domainCount: 10, accounts: { canAdd: true, maxDomains: 50, domainCount: 1 } }),
      }),
    );
    page = create().componentInstance;
    expect([page.canAdd(), page.operatorAllowed(), page.accountsAllowed()]).toEqual([true, false, true]);
  });

  it('opens a new domain and keeps a refusal with its pointer in the dialog', () => {
    const page = create().componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    page.openAdd();
    page.addValue.set({ kind: 'new', name: 'new.example', dnsAccountId: 'acc' });
    page.submitAdd();
    expect(service['create']).toHaveBeenCalledWith('new.example', 'acc');
    expect(navigate).toHaveBeenCalledWith(['/addons', 'domains', 'z2']);

    service['create'].mockReturnValue(
      throwError(() => ({
        error: { code: 'DNS_DOMAIN_COVERED_BY_OWN', relation: 'same', parent: { id: 'z1', name: 'shop.example' } },
      })),
    );
    page.openAdd();
    page.addValue.set({ kind: 'new', name: 'shop.example', dnsAccountId: null });
    page.submitAdd();
    expect(page.addOpen()).toBe(true);
    expect(page.addError()).toContain('already have');
    expect(page.addErrorLink()).toEqual(['/addons', 'domains', 'z1']);
  });

  it('says whether removing deletes the zone or only disconnects it', () => {
    expect(dnsDomainRemoveMessage({ name: 'a.example', dnsAccount: null })).toContain('deleted at our DNS provider');
    expect(
      dnsDomainRemoveMessage({ name: 'a.example', dnsAccount: { id: 'x', name: 'x', status: 'valid' } }),
    ).toContain('stay in your DNS account');
  });

  describe('of one DNS account', () => {
    const account: DnsDomainsAccount = { id: 'acc', status: 'valid', isActive: true };
    const inAccount = domain({
      id: 'z3',
      name: 'mine.example',
      dnsAccount: { id: 'acc', name: 'Mine', status: 'valid' },
    });
    const elsewhere = domain({ id: 'z4', dnsAccount: { id: 'other', name: 'Other', status: 'valid' } });
    const accounts = { canAdd: true, maxDomains: 50, domainCount: 1 };

    beforeEach(() =>
      service['list'].mockReturnValue(
        of({ domains: [domain({}), sub, inAccount, elsewhere], limits: limits({ accounts }) }),
      ),
    );

    it('shows only its domains, with all actions and without the columns that are always the same', () => {
      const list = create(account).componentInstance;

      expect(list.domains().map((row) => row.id)).toEqual(['z3']);
      expect(list.columns().map(({ id }) => id)).toEqual(['name', 'status', 'services', 'created']);
      expect(list.rowMenu(inAccount).map(({ id }) => id)).toEqual(['open', 'verify', 'copy', 'copy-id', 'delete']);
    });

    it('adds only to a usable account', () => {
      expect(create(account).componentInstance.canAdd()).toBe(true);
      expect(create({ ...account, isActive: false }).componentInstance.canAdd()).toBe(false);
      expect(create({ ...account, status: 'invalid' }).componentInstance.canAdd()).toBe(false);

      service['list'].mockReturnValue(of({ domains: [], limits: limits() }));

      // The operator's DNS would be allowed, but that is not this account.
      expect(create(account).componentInstance.canAdd()).toBe(false);
    });

    it('tells the page when a domain was removed', () => {
      const list = create(account).componentInstance;
      const changed = jest.fn();

      list.changed.subscribe(changed);
      list.onRowAction(inAccount, 'delete');
      list.confirmDelete();
      expect(service['delete']).toHaveBeenCalledWith('z3');
      expect(changed).toHaveBeenCalledTimes(1);
    });
  });
});
