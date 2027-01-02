import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import { type Observable, of, Subject, throwError } from 'rxjs';

import { InterconnectService } from '../../services/interconnect.service';
import { LIST } from '../../testing/interconnect.testing';

import {
  clearInterconnectLookup,
  loadInterconnectLookup,
  loadInterconnectLookupFailure,
  loadInterconnectLookupSuccess,
  loadInterconnectOwners,
  loadInterconnectOwnerSuccess,
} from './interconnect-lookups.actions';
import { loadInterconnectLookup$, loadInterconnectOwners$ } from './interconnect-lookups.effects';

describe('interconnect lookups effects', () => {
  let actions$: Subject<Action>;
  const service = { lookup: jest.fn(), findOwnerEmail: jest.fn() };

  beforeEach(() => {
    jest.resetAllMocks();
    actions$ = new Subject();
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: InterconnectService, useValue: service }],
    });
  });

  function run(effect: () => Observable<Action>): Action[] {
    const seen: Action[] = [];

    TestBed.runInInjectionContext(effect).subscribe((action) => seen.push(action));

    return seen;
  }

  it('answers a dialog with data or with a readable error', () => {
    const seen = run(loadInterconnectLookup$);

    service.lookup.mockReturnValueOnce(of(LIST)).mockReturnValueOnce(throwError(() => new Error('Not now')));
    actions$.next(loadInterconnectLookup({ request: { kind: 'networks' } }));
    actions$.next(loadInterconnectLookup({ request: { kind: 'services', adminMode: false } }));

    expect(seen).toEqual([
      loadInterconnectLookupSuccess({ lookup: 'networks', data: LIST }),
      loadInterconnectLookupFailure({ lookup: 'services', error: 'Not now' }),
    ]);
  });

  it('counts only the last request of a kind and drops it with the dialog', () => {
    const answers = [new Subject(), new Subject(), new Subject()];
    const seen = run(loadInterconnectLookup$);
    const subnets = (memberId: string) =>
      loadInterconnectLookup({ request: { kind: 'subnets', networkId: 'n-1', memberId, adminMode: false } });

    for (const answer of answers) service.lookup.mockReturnValueOnce(answer);

    actions$.next(subnets('a'));
    actions$.next(subnets('b'));
    actions$.next(loadInterconnectLookup({ request: { kind: 'networks' } }));
    answers[0].next([]);
    actions$.next(clearInterconnectLookup({ lookup: 'networks' }));
    answers[2].next(LIST);
    answers[1].next([]);

    expect(seen).toEqual([loadInterconnectLookupSuccess({ lookup: 'subnets', data: [] })]);
  });

  it('goes on when an owner cannot be read', () => {
    const seen = run(loadInterconnectOwners$);

    service.findOwnerEmail.mockImplementation((userId: string) =>
      userId === 'user-1' ? throwError(() => new Error('gone')) : of(userId === 'user-2' ? null : 'c@example.com'),
    );
    actions$.next(loadInterconnectOwners({ userIds: ['user-1', 'user-2', 'user-3'] }));

    expect(seen).toEqual([loadInterconnectOwnerSuccess({ userId: 'user-3', email: 'c@example.com' })]);
  });
});
