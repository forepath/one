import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { AdminDnsZonesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { DnsDomainsService } from '../dns-domains.service';
import { DnsManagerService } from '../dns-manager.service';

import { DnsDomainDetailPageComponent } from './dns-domain-detail-page.component';

const base = {
  id: 'z1',
  type: 'own',
  name: 'shop.example',
  parentZone: null,
  dnsAccount: null,
  status: 'active',
  nameservers: ['ns1.example'],
  services: [],
  writable: true,
  readOnlyReason: null,
  assignable: true,
  deletable: true,
  createdBy: 'customer',
  createdAt: '2026-12-01T00:00:00.000Z',
  lastVerifiedAt: null,
  removalAt: null,
  capabilities: { recordTypes: ['A', 'NS'], proxied: false },
  recordQuota: 50,
};
const service = {
  grantId: 'g1',
  subscriptionId: 's1',
  itemId: 'i1',
  name: 'Server',
  subscriptionNumber: 'SUB-1',
  access: 'write',
  suspended: false,
  removable: true,
};

describe('DnsDomainDetailPageComponent', () => {
  let domains: Record<string, jest.Mock>;
  let grants: Record<string, jest.Mock>;
  let zones: Record<string, jest.Mock>;

  function create(data: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      imports: [DnsDomainDetailPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data }, paramMap: of(convertToParamMap({ domainId: 'z1' })) },
        },
        { provide: DnsDomainsService, useValue: domains },
        { provide: DnsManagerService, useValue: grants },
        { provide: AdminDnsZonesService, useValue: zones },
        { provide: NotifyService, useValue: { success: jest.fn(), error: jest.fn(), result: jest.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(DnsDomainDetailPageComponent);

    fixture.detectChanges();
    fixture.detectChanges();

    return fixture;
  }

  const has = (fixture: ReturnType<typeof create>, id: string) =>
    !!fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(() => {
    domains = {
      get: jest.fn(() => of(base)),
      getAsAdmin: jest.fn(() => of({ ...base, kind: 'customer', ownerEmail: 'c@example.com', subdomains: [] })),
      listRecords: jest.fn(() => of([])),
      assignableServices: jest.fn(() => of([{ ...service, itemId: 'i2' }])),
      assign: jest.fn(() => of(base)),
      unassign: jest.fn(() => of(undefined)),
    };
    grants = { listRecords: jest.fn(() => of([])) };
    zones = { verifyZone: jest.fn(() => of({ status: 'active' })) };
  });

  it('shows the facts of the domain above the tabs, with the provider only for staff', () => {
    const keys = (fixture: ReturnType<typeof create>) =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="dns-domain-details"] [data-key]')].map((item) =>
        (item as HTMLElement).getAttribute('data-key'),
      );
    const customer = create();

    expect(keys(customer)).toEqual(['nameservers', 'hosting', 'recordQuota', 'lastVerified', 'created']);
    expect(customer.nativeElement.querySelector('[data-key="nameservers"] dd').textContent).toContain('ns1.example');

    TestBed.resetTestingModule();
    domains['getAsAdmin'].mockReturnValue(
      of({
        ...base,
        kind: 'customer',
        ownerEmail: 'c@example.com',
        subdomains: [],
        recordQuota: 0,
        providerName: 'Cloudflare',
        description: 'Shop',
        isServiceHostnameZone: false,
        allowCustomerSubdomains: false,
      }),
    );

    expect(keys(create({ dnsDomainsAdmin: true }))).toEqual([
      'nameservers',
      'provider',
      'lastVerified',
      'created',
      'description',
    ]);
  });

  it('reads the records of an own domain through the domain', () => {
    const fixture = create();

    expect(domains['listRecords']).toHaveBeenCalledWith('z1', false);
    expect(fixture.componentInstance.tabs()).toEqual(['records', 'services']);
    expect(has(fixture, 'dns-domain-delete')).toBe(true);
    expect(has(fixture, 'dns-domain-nameservers')).toBe(false);
  });

  it('does not load the records again when services change', () => {
    const fixture = create();

    fixture.componentInstance.openAssign();
    fixture.componentInstance.submitAssign();
    fixture.detectChanges();
    expect(domains['assign']).toHaveBeenCalledWith('z1', { subscriptionId: 's1', itemId: 'i2' }, false);
    expect(domains['get']).toHaveBeenCalledTimes(2);
    expect(domains['listRecords']).toHaveBeenCalledTimes(1);
  });

  it('reads the records of a subdomain through its service and shows the parent', () => {
    domains['get'].mockReturnValue(
      of({ ...base, type: 'subdomain', parentZone: 'spirde.com', deletable: false, services: [service] }),
    );
    const fixture = create();

    expect(grants['listRecords']).toHaveBeenCalledWith('s1', 'i1', 'z1');
    expect(domains['listRecords']).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Subdomain of spirde.com');
    expect(has(fixture, 'dns-domain-verify')).toBe(false);
  });

  it('explains pending, expiring and read-only domains', () => {
    domains['get'].mockReturnValue(
      of({
        ...base,
        status: 'pending',
        removalAt: '2027-01-01T00:00:00.000Z',
        writable: false,
        readOnlyReason: 'account',
      }),
    );
    const fixture = create();

    expect(
      ['dns-domain-nameservers', 'dns-domain-removal', 'dns-domain-read-only'].map((id) => has(fixture, id)),
    ).toEqual([true, true, true]);
    expect(has(fixture, 'dns-record-add')).toBe(false);
  });

  it('shows admins the subdomains of a platform zone instead of records, and never deletes', () => {
    domains['getAsAdmin'].mockReturnValue(
      of({ ...base, kind: 'platform', ownerEmail: null, subdomains: [{ ...service, name: 'demo.shop.example' }] }),
    );
    const fixture = create({ dnsDomainsAdmin: true });

    expect(fixture.componentInstance.tabs()).toEqual(['subdomains']);
    expect(domains['listRecords']).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('demo.shop.example');
    expect(has(fixture, 'dns-domain-delete')).toBe(false);
    fixture.componentInstance.verify();
    expect(zones['verifyZone']).toHaveBeenCalledWith('z1');
  });

  it.each([
    [{ dnsDomainsAdmin: true }, ['/administration', 'dns-zones']],
    [{}, ['/addons', 'domains']],
  ])('leads back to the list it was opened from (%j)', (data, link) => {
    domains['getAsAdmin'].mockReturnValue(of({ ...base, kind: 'customer', ownerEmail: null, subdomains: [] }));

    expect(create(data).componentInstance.listLink).toEqual(link);
  });
});
