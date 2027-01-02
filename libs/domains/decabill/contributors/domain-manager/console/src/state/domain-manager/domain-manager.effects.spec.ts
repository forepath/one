import { Actions } from '@ngrx/effects';
import type { Action } from '@ngrx/store';
import { merge, of, Subject, throwError } from 'rxjs';

import type { DomainRequestsService } from '../../services/domain-requests.service';
import { DOMAIN, SECOND_FACTOR_STUB } from '../../testing/domain-manager.testing';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './domain-manager.actions';
import { changeDomain$, loadDomainValue$ } from './domain-manager.effects';

describe('domain-manager effects', () => {
  const requests = { load: jest.fn(), change: jest.fn() };
  const renew = { kind: 'renew', domainId: 'd1', adminMode: false } as const;
  let actions$: Subject<Action>;
  let results: Action[];

  beforeEach(() => {
    jest.resetAllMocks();
    actions$ = new Subject();
    results = [];

    const service = requests as unknown as DomainRequestsService;

    merge<Action[]>(
      loadDomainValue$(new Actions(actions$), service),
      changeDomain$(new Actions(actions$), service, SECOND_FACTOR_STUB),
    ).subscribe((action) => results.push(action));
  });

  it('only keeps the newest request for a value, next to requests for others', () => {
    const answers = [new Subject(), new Subject(), new Subject()];

    answers.forEach((answer) => requests.load.mockReturnValueOnce(answer));
    actions$.next(load({ request: { kind: 'connectable', accountId: 'a' } }));
    actions$.next(load({ request: { kind: 'plans' } }));
    actions$.next(load({ request: { kind: 'connectable', accountId: 'b' } }));
    answers.forEach((answer) => answer.next([]));

    expect(results).toEqual([
      loadSuccess({ request: { kind: 'plans' }, value: [] }),
      loadSuccess({ request: { kind: 'connectable', accountId: 'b' }, value: [] }),
    ]);
  });

  it('can load again after a failure and passes on whether anybody is told', () => {
    requests.load.mockReturnValueOnce(throwError(() => new Error('Down'))).mockReturnValueOnce(of([]));
    actions$.next(load({ request: { kind: 'plans' }, silent: true }));
    actions$.next(load({ request: { kind: 'plans' } }));

    expect(results).toEqual([
      loadFailure({ request: { kind: 'plans' }, error: 'Down', silent: true }),
      loadSuccess({ request: { kind: 'plans' }, value: [] }),
    ]);
  });

  it('ends the requests of a view that closes', () => {
    const answer = new Subject();

    requests.load.mockReturnValue(answer);
    requests.change.mockReturnValue(answer);
    actions$.next(load({ request: { kind: 'contacts', adminMode: false } }));
    actions$.next(change({ change: renew }));
    actions$.next(closeView({ view: 'list' }));
    expect(answer.observed).toBe(true);
    actions$.next(closeView({ view: 'domain' }));
    expect(answer.observed).toBe(false);
  });

  it('passes on the result of a change, or why it was refused and what the server asks for', () => {
    const challenge = { code: 'STEP_UP_2FA_REQUIRED', method: 'totp', methods: ['totp'], webauthn: null } as const;

    requests.change
      .mockReturnValueOnce(of(DOMAIN))
      .mockReturnValueOnce(throwError(() => ({ error: { code: 'DOMAIN_BUSY' } })))
      .mockReturnValueOnce(throwError(() => ({ message: 'Code needed', challenge })));
    actions$.next(change({ change: renew }));
    actions$.next(change({ change: renew }));
    actions$.next(change({ change: { kind: 'revealAuthCode', domainId: 'd1', proof: {} } }));

    expect(results).toEqual([
      changeSuccess({ change: renew, result: DOMAIN }),
      changeFailure({
        failure: { kind: 'renew', message: expect.stringContaining('Another change'), challenge: null },
      }),
      changeFailure({ failure: { kind: 'revealAuthCode', message: 'Code needed', challenge } as never }),
    ]);
  });
});
