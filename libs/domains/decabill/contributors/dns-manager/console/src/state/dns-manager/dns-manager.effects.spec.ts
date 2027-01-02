import { Actions } from '@ngrx/effects';
import type { Action } from '@ngrx/store';
import { merge, of, Subject, throwError } from 'rxjs';

import type { DnsRequestsService } from '../../services/dns-requests.service';

import { change, changeFailure, changeSuccess, closeView, load, loadFailure, loadSuccess } from './dns-manager.actions';
import { changeDns$, loadDnsValue$ } from './dns-manager.effects';

describe('dns-manager effects', () => {
  const requests = { load: jest.fn(), change: jest.fn() };
  let actions$: Subject<Action>;
  let results: Action[];

  beforeEach(() => {
    jest.resetAllMocks();
    actions$ = new Subject();
    results = [];

    const service = requests as unknown as DnsRequestsService;

    merge<Action[]>(
      loadDnsValue$(new Actions(actions$), service),
      changeDns$(new Actions(actions$), service),
    ).subscribe((action) => results.push(action));
  });

  it('only keeps the newest request for a value, next to requests for others', () => {
    const answers = [new Subject(), new Subject(), new Subject()];

    answers.forEach((answer) => requests.load.mockReturnValueOnce(answer));
    actions$.next(load({ request: { kind: 'accountZones', accountId: 'a' } }));
    actions$.next(load({ request: { kind: 'zones' } }));
    actions$.next(load({ request: { kind: 'accountZones', accountId: 'b' } }));
    answers.forEach((answer) => answer.next([]));

    expect(results).toEqual([
      loadSuccess({ request: { kind: 'zones' }, value: [] }),
      loadSuccess({ request: { kind: 'accountZones', accountId: 'b' }, value: [] }),
    ]);
  });

  it('can load again after a failure', () => {
    requests.load.mockReturnValueOnce(throwError(() => new Error('Down'))).mockReturnValueOnce(of([]));
    actions$.next(load({ request: { kind: 'zones' } }));
    actions$.next(load({ request: { kind: 'zones' } }));

    expect(results).toEqual([
      loadFailure({ request: { kind: 'zones' }, error: 'Down' }),
      loadSuccess({ request: { kind: 'zones' }, value: [] }),
    ]);
  });

  it('ends the requests of a view that closes', () => {
    const answer = new Subject();
    const verify = { kind: 'verifyDomain', domainId: 'z', adminMode: false } as const;

    requests.load.mockReturnValue(answer);
    requests.change.mockReturnValue(answer);
    actions$.next(load({ request: { kind: 'domains' } }));
    actions$.next(change({ change: verify }));
    actions$.next(closeView({ view: 'records' }));
    expect(answer.observed).toBe(true);
    actions$.next(closeView({ view: 'domains' }));
    expect(answer.observed).toBe(false);
  });

  it('passes on the result of a change, or why it was refused and where the domain is', () => {
    const create = { kind: 'createDomain', name: 'a.example', dnsAccountId: null } as const;
    const body = { code: 'DNS_DOMAIN_COVERED_BY_OWN', relation: 'same', parent: { id: 'z1', name: 'a.example' } };

    requests.change.mockReturnValueOnce(of({ id: 'z2' })).mockReturnValueOnce(throwError(() => ({ error: body })));
    actions$.next(change({ change: create }));
    actions$.next(change({ change: create }));

    expect(results).toEqual([
      changeSuccess({ change: create, result: { id: 'z2' } as never }),
      changeFailure({
        failure: {
          kind: 'createDomain',
          message: 'You already have the domain a.example.',
          link: ['/addons', 'domains', 'z1'],
        },
      }),
    ]);
  });
});
