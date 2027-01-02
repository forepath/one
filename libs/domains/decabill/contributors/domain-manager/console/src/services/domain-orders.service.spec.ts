import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { of } from 'rxjs';

import { CONTACT, TLD } from '../testing/domain-manager.testing';

import { DomainContactsService } from './domain-contacts.service';
import { DomainHostService } from './domain-host.service';
import { DomainOrdersService } from './domain-orders.service';

describe('DomainOrdersService', () => {
  const base = 'http://api/contributor/addon/domain-manager';
  const host = { listAccountChoices: jest.fn(() => of(['account'])), listDnsAccounts: jest.fn(() => of(['dns'])) };
  let orders: DomainOrdersService;
  let http: HttpTestingController;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'http://api' },
        DomainOrdersService,
        { provide: DomainContactsService, useValue: { list: () => of([CONTACT]) } },
        { provide: DomainHostService, useValue: host },
      ],
    });
    orders = TestBed.inject(DomainOrdersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for own accounts only when the plan allows them', () => {
    const choices = jest.fn();

    orders.getChoices({ id: 'p1', serviceTypeId: 't1' }).subscribe(choices);
    http.expectOne(`${base}/plans/p1/tlds`).flush([TLD]);
    expect(choices).toHaveBeenLastCalledWith({ contacts: [CONTACT], tlds: [TLD], accounts: [], dnsAccounts: [] });
    expect(host.listAccountChoices).not.toHaveBeenCalled();

    orders
      .getChoices({
        id: 'p1',
        serviceTypeId: 't1',
        customerCloudAccountMode: 'optional',
        customerDnsAccountMode: 'required',
      })
      .subscribe(choices);
    http.expectOne(`${base}/plans/p1/tlds`).flush([TLD]);
    expect(choices).toHaveBeenLastCalledWith(expect.objectContaining({ accounts: ['account'], dnsAccounts: ['dns'] }));
    expect(host.listAccountChoices).toHaveBeenCalledWith('t1');
  });

  it('checks names, at an own registrar account if one is chosen', () => {
    orders.check('p1', ['a.com'], null).subscribe();
    expect(http.expectOne(`${base}/check`).request.body).toEqual({ planId: 'p1', names: ['a.com'] });
    orders.check('p1', ['a.com'], 'a1').subscribe();
    expect(http.expectOne(`${base}/check`).request.body).toEqual({
      planId: 'p1',
      names: ['a.com'],
      customerCloudAccountId: 'a1',
    });
  });

  it('lists plans and the domains of an account', () => {
    orders.listPlans().subscribe();
    http.expectOne(`${base}/plans`).flush([]);
    orders.listConnectable('a/1').subscribe();
    http.expectOne(`${base}/accounts/a%2F1/domains`).flush([]);
  });
});
