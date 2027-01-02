import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import {
  createNotify,
  DOMAIN_DETAIL as base,
  findByTestId,
  provideDnsManagerTesting,
  SERVICE as service,
} from '../../testing/dns-manager.testing';
import { DnsAssignDomainDialogComponent } from '../dns-assign-domain-dialog/dns-assign-domain-dialog.component';

import { DnsDomainDetailPageComponent } from './dns-domain-detail-page.component';

describe('DnsDomainDetailPageComponent', () => {
  let domains: Record<string, jest.Mock>;
  let grants: Record<string, jest.Mock>;
  let zones: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;

  function create(data: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      imports: [DnsDomainDetailPageComponent],
      providers: [
        ...provideDnsManagerTesting({ domains, manager: grants, host: zones, notify }),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data }, paramMap: of(convertToParamMap({ domainId: 'z1' })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(DnsDomainDetailPageComponent);

    fixture.detectChanges();
    fixture.detectChanges();

    return fixture;
  }

  const has = (fixture: ReturnType<typeof create>, id: string): boolean => findByTestId(fixture, id) !== null;

  beforeEach(() => {
    notify = createNotify();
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
    const target = fixture.componentInstance.recordTarget();

    fixture.componentInstance.onTabChange('services');
    fixture.detectChanges();
    findByTestId(fixture, 'dns-domain-assign')?.querySelector('button')?.click();
    fixture.detectChanges();

    const dialog = fixture.debugElement.query(By.directive(DnsAssignDomainDialogComponent));

    (dialog.componentInstance as DnsAssignDomainDialogComponent).submit();
    fixture.componentInstance.onTabChange('records');
    fixture.detectChanges();
    expect(domains['assign']).toHaveBeenCalledWith('z1', { subscriptionId: 's1', itemId: 'i2' }, false);
    expect(domains['get']).toHaveBeenCalledTimes(2);
    expect(target).toBe(fixture.componentInstance.recordTarget());
  });

  it('reads the records of a subdomain through its service and shows the parent', () => {
    domains['get'].mockReturnValue(
      of({ ...base, type: 'subdomain', parentZone: 'spirde.com', deletable: false, services: [service] }),
    );
    const fixture = create();

    expect(grants['listRecords']).toHaveBeenCalledWith('s1', 'i1', 'z1', false);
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

  it('goes back to the list after the domain is deleted and toasts a refusal', () => {
    const page = create().componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    domains['delete'] = jest.fn(() => throwError(() => ({ error: { code: 'DNS_DOMAIN_ASSIGNED' } })));
    page.confirmDelete();
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('still assigned to services'));
    expect(navigate).not.toHaveBeenCalled();

    domains['delete'].mockReturnValue(of(undefined));
    page.confirmDelete();
    expect(domains['delete']).toHaveBeenCalledWith('z1');
    expect(navigate).toHaveBeenCalledWith(['/addons', 'domains']);
  });

  it('forgets the domain when it closes', () => {
    const fixture = create();
    const { componentInstance } = fixture;

    expect(componentInstance.domain()?.id).toBe('z1');
    fixture.destroy();
    TestBed.inject(DnsManagerFacade)
      .value$('domain')
      .subscribe((value) => expect(value).toBeNull());
  });
});
