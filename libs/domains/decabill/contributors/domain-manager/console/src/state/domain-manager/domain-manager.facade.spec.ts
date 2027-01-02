import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { DOMAIN, provideDomainManagerTesting } from '../../testing/domain-manager.testing';

import { DomainManagerFacade } from './domain-manager.facade';

describe('DomainManagerFacade', () => {
  const orders = { listPlans: jest.fn(() => of([])) };
  const domains = { update: jest.fn(), resendVerification: jest.fn(() => of(undefined)) };
  let facade: DomainManagerFacade;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideDomainManagerTesting({ orders, domains }) });
    facade = TestBed.inject(DomainManagerFacade);
  });

  it('tells when a value arrives and forgets it with its view', () => {
    const values: unknown[] = [];
    const arrived = jest.fn();

    facade.value$('plans').subscribe((value) => values.push(value));
    facade.loaded$('plans').subscribe(arrived);
    facade.load({ kind: 'plans' });
    expect(arrived).toHaveBeenCalledWith([]);
    facade.closeView('order');
    facade.closeView('list');
    expect(values).toEqual([null, [], null]);
  });

  it('tells each change only to those who wait for its kind or area', () => {
    const seen: string[] = [];
    const ref = { domainId: 'd1', adminMode: false };

    facade.changed$('resendVerification').subscribe(() => seen.push('sent'));
    facade.updated$().subscribe(({ update, domain }) => seen.push(`${update.kind} ${domain.id}`));
    facade.refused$('domain').subscribe(({ message }) => seen.push(message));
    facade.refused$('contacts').subscribe(() => seen.push('contacts'));

    domains.update.mockReturnValueOnce(of(DOMAIN)).mockReturnValueOnce(throwError(() => new Error('No')));
    facade.change({ kind: 'renew', ...ref });
    facade.change({ kind: 'resendVerification', ...ref });
    facade.change({ kind: 'refresh', ...ref });
    expect(seen).toEqual(['renew d1', 'sent', 'No']);
  });
});
