import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';

import type { DomainUpdate } from '../types/domain-requests.types';

import { RegisteredDomainsService } from './registered-domains.service';

describe('RegisteredDomainsService', () => {
  const customer = 'http://api/contributor/addon/domain-manager';
  const admin = 'http://api/admin/billing/contributor/addon/domain-manager';
  let domains: RegisteredDomainsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        RegisteredDomainsService,
      ],
    });
    domains = TestBed.inject(RegisteredDomainsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends only the filters that are set', () => {
    domains.list({ search: '', status: 'active', limit: 25, offset: 0 }).subscribe();
    http.expectOne(`${customer}/domains?status=active&limit=25&offset=0`).flush({});
  });

  it('finds a domain by itself or by its subscription, in both areas', () => {
    domains.get({ kind: 'domain', id: 'a/b' }, false).subscribe();
    http.expectOne(`${customer}/domains/a%2Fb`).flush({});
    domains.get({ kind: 'subscription', id: 's1' }, true).subscribe();
    http.expectOne(`${admin}/subscriptions/s1/domain`).flush({});
    domains.listOperations('d1', true).subscribe();
    http.expectOne(`${admin}/domains/d1/operations`).flush([]);
  });

  it.each<[DomainUpdate, string, string, object]>([
    [{ kind: 'setNameservers', input: { mode: 'zone' } }, 'PUT', 'nameservers', { mode: 'zone' }],
    [{ kind: 'setSwitch', setting: 'lock', enabled: true }, 'PUT', 'lock', { enabled: true }],
    [{ kind: 'setSwitch', setting: 'privacy', enabled: false }, 'PUT', 'privacy', { enabled: false }],
    [{ kind: 'setDnssec', input: { enabled: false } }, 'PUT', 'dnssec', { enabled: false }],
    [{ kind: 'setContacts', roles: { ownerContactId: 'c1' } }, 'PUT', 'contacts', { ownerContactId: 'c1' }],
    [{ kind: 'renew' }, 'POST', 'renew', {}],
    [{ kind: 'refresh' }, 'POST', 'refresh', {}],
    [{ kind: 'retry', input: { authCode: 'x' } }, 'POST', 'retry', { authCode: 'x' }],
  ])('%#: changes a domain (%j)', (update, method, path, body) => {
    domains.update('d1', update, false).subscribe();

    const { request } = http.expectOne(`${customer}/domains/d1/${path}`);

    expect([request.method, request.body]).toEqual([method, body]);
  });

  it('asks for the transfer code only as the customer', () => {
    domains.revealAuthCode('d1', { currentPassword: 'p' }).subscribe();
    expect(http.expectOne(`${customer}/domains/d1/auth-code`).request.body).toEqual({ currentPassword: 'p' });
    domains.resendVerification('d1', true).subscribe();
    http.expectOne(`${admin}/domains/d1/verification-email`).flush(null);
  });
});
