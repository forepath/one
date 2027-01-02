import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { provideDnsManagerTesting } from '../../testing/dns-manager.testing';
import type { DnsOwnDomainValue } from '../../types/dns-own-domains.types';

import { DnsOwnDomainFormComponent } from './dns-own-domain-form.component';

const account = (id: string, patch: object = {}) => ({
  id,
  name: `Account ${id}`,
  providerName: 'Cloudflare',
  status: 'valid',
  isActive: true,
  ...patch,
});

describe('DnsOwnDomainFormComponent', () => {
  let service: Record<string, jest.Mock>;
  let values: Array<DnsOwnDomainValue | null>;

  function create(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
      imports: [DnsOwnDomainFormComponent],
      providers: provideDnsManagerTesting({ host: service }),
    });
    const fixture = TestBed.createComponent(DnsOwnDomainFormComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.componentInstance.valueChange.subscribe((value) => values.push(value));
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    values = [];
    service = {
      listAccounts: jest.fn(() =>
        of([account('a1'), account('a2', { status: 'invalid' }), account('a3', { isActive: false })]),
      ),
      listAccountZones: jest.fn(() =>
        of([
          { name: 'used.example', status: 'active', connected: true },
          { name: 'free.example', status: 'active', connected: false },
        ]),
      ),
    };
  });

  it("offers a new domain at the operator's DNS without asking for accounts", () => {
    const fixture = create({ operatorAllowed: true });

    expect(service['listAccounts']).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-testid="dns-own-domain-source"]')).toBeNull();
    fixture.componentInstance.name.set(' shop.example ');
    fixture.detectChanges();
    expect(values.at(-1)).toEqual({ kind: 'new', name: 'shop.example', dnsAccountId: null });
  });

  it('only offers usable accounts and their zones that are not connected yet', () => {
    const fixture = create({ operatorAllowed: true, accountsAllowed: true });

    expect(fixture.componentInstance.accounts().map((item) => item.id)).toEqual(['a1']);
    fixture.componentInstance.setSource('a1');
    fixture.detectChanges();
    expect(fixture.componentInstance.zones().map((zone) => zone.name)).toEqual(['free.example']);
    expect(values.at(-1)).toEqual({ kind: 'new', name: 'free.example', dnsAccountId: 'a1' });

    fixture.componentInstance.zoneName.set('');
    fixture.componentInstance.name.set('new.example');
    fixture.detectChanges();
    expect(values.at(-1)).toEqual({ kind: 'new', name: 'new.example', dnsAccountId: 'a1' });
  });

  it('starts with a domain the customer already has', () => {
    create({ existing: [{ id: 'z1', name: 'a.example' }], operatorAllowed: true });
    expect(values.at(-1)).toEqual({ kind: 'existing', domainId: 'z1' });
  });

  it('adds to a given account without asking for the source', () => {
    const fixture = create({ account: { id: 'a1' }, accountsAllowed: true });

    expect(fixture.componentInstance.source()).toBe('a1');
    expect(fixture.nativeElement.querySelector('[data-testid="dns-own-domain-source"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="dns-own-domain-zone"]')).not.toBeNull();
  });

  it('selects the first account when only accounts are allowed and links to add one otherwise', () => {
    expect(create({ accountsAllowed: true }).componentInstance.source()).toBe('a1');

    TestBed.resetTestingModule();
    service['listAccounts'].mockReturnValue(of([]));
    const fixture = create({ accountsAllowed: true });

    expect(fixture.nativeElement.querySelector('[data-testid="dns-own-domain-no-account"] a')).not.toBeNull();
    expect(values.at(-1)).toBeNull();
  });

  it('shows why the zones of an account are missing until another source is chosen', () => {
    service['listAccountZones'].mockReturnValue(throwError(() => new Error('Token rejected')));
    const form = create({ operatorAllowed: true, accountsAllowed: true }).componentInstance;

    form.setSource('a1');
    expect(form.error()).toBe('Token rejected');
    form.setSource('operator');
    expect(form.error()).toBeNull();
  });
});
