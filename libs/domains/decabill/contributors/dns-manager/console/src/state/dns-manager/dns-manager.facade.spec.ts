import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { provideDnsManagerTesting } from '../../testing/dns-manager.testing';

import { DnsManagerFacade } from './dns-manager.facade';

describe('DnsManagerFacade', () => {
  const host = { listZones: jest.fn(() => of([])), verifyZone: jest.fn() };
  let facade: DnsManagerFacade;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideDnsManagerTesting({ host }) });
    facade = TestBed.inject(DnsManagerFacade);
  });

  it('tells when a value arrives and forgets it with its view', () => {
    const values: unknown[] = [];
    const arrived = jest.fn();

    facade.value$('zones').subscribe((value) => values.push(value));
    facade.loaded$('zones').subscribe(arrived);
    facade.load({ kind: 'zones' });
    expect(arrived).toHaveBeenCalledWith([]);
    facade.closeView('service');
    expect(values).toEqual([null, [], null]);
  });

  it('tells each change only to those who wait for its kind or area', () => {
    const seen: string[] = [];
    const verify = { kind: 'verifyDomain', domainId: 'z', adminMode: true } as const;

    facade.changed$('verifyDomain').subscribe(({ status }) => seen.push(status));
    facade.changed$('deleteDomain').subscribe(() => seen.push('deleted'));
    facade.refused$('domains').subscribe(({ message }) => seen.push(message));
    facade.refused$('records').subscribe(() => seen.push('records'));

    host.verifyZone
      .mockReturnValueOnce(of({ status: 'active' }))
      .mockReturnValueOnce(throwError(() => new Error('No')));
    facade.change(verify);
    facade.change(verify);
    expect(seen).toEqual(['active', 'No']);
  });
});
