import { Actions } from '@ngrx/effects';
import type { Action } from '@ngrx/store';
import { merge, of, Subject, throwError } from 'rxjs';

import type { BackupRequestsService } from '../../services/backup-requests.service';
import { OVERVIEW, SECOND_FACTOR_STUB, TARGET } from '../../testing/backup-manager.testing';
import type { BackupRequest } from '../../types/backup-requests.types';

import {
  change,
  changeFailure,
  changeSuccess,
  closeView,
  load,
  loadFailure,
  loadSuccess,
} from './backup-manager.actions';
import { changeBackups$, loadBackupValue$, pollBackupValue$ } from './backup-manager.effects';

describe('backup-manager effects', () => {
  const requests = { load: jest.fn(), change: jest.fn() };
  const makeDefault = { kind: 'setDefaultTarget', targetId: 't', admin: false } as const;
  const targets: BackupRequest = { kind: 'targets', admin: false };
  const overview: BackupRequest = { kind: 'overview', subscriptionId: 's', itemId: 'i', admin: false };
  let actions$: Subject<Action>;
  let results: Action[];

  beforeEach(() => {
    jest.resetAllMocks();
    actions$ = new Subject();
    results = [];

    const service = requests as unknown as BackupRequestsService;

    merge<Action[]>(
      loadBackupValue$(new Actions(actions$), service),
      pollBackupValue$(new Actions(actions$)),
      changeBackups$(new Actions(actions$), service, SECOND_FACTOR_STUB),
    ).subscribe((action) => results.push(action));
  });

  it('only keeps the newest request for a value, next to requests for others', () => {
    const answers = [new Subject(), new Subject(), new Subject()];
    const folder = (path: string): BackupRequest => ({ kind: 'folder', backupId: 'b', path, admin: false });

    answers.forEach((answer) => requests.load.mockReturnValueOnce(answer));
    actions$.next(load({ request: folder('/') }));
    actions$.next(load({ request: targets }));
    actions$.next(load({ request: folder('/etc') }));
    answers.forEach((answer) => answer.next([]));

    expect(results).toEqual([
      loadSuccess({ request: targets, value: [] }),
      loadSuccess({ request: folder('/etc'), value: [] as never }),
    ]);
  });

  it('can load again after a failure', () => {
    requests.load
      .mockReturnValueOnce(throwError(() => ({ error: { message: 'Down' } })))
      .mockReturnValueOnce(of([TARGET]));
    actions$.next(load({ request: targets }));
    actions$.next(load({ request: targets }));

    expect(results).toEqual([
      loadFailure({ request: targets, error: 'Down' }),
      loadSuccess({ request: targets, value: [TARGET] }),
    ]);
  });

  it('ends the requests of a view that closes', () => {
    const answer = new Subject();

    requests.load.mockReturnValue(answer);
    requests.change.mockReturnValue(answer);
    actions$.next(load({ request: targets }));
    actions$.next(change({ change: makeDefault }));
    actions$.next(closeView({ view: 'tab' }));
    expect(answer.observed).toBe(true);
    actions$.next(closeView({ view: 'targets' }));
    expect(answer.observed).toBe(false);
  });

  it('passes on the result of a change, or why it was refused and what the server asks for', () => {
    const challenge = { code: 'STEP_UP_2FA_REQUIRED', method: 'totp', methods: ['totp'], webauthn: null };

    requests.change
      .mockReturnValueOnce(of(TARGET))
      .mockReturnValueOnce(throwError(() => ({ error: { code: 'target_in_use' }, challenge })));
    actions$.next(change({ change: makeDefault }));
    actions$.next(change({ change: makeDefault }));

    expect(results).toEqual([
      changeSuccess({ kind: 'setDefaultTarget', result: TARGET }),
      changeFailure({
        failure: {
          kind: 'setDefaultTarget',
          message: expect.stringContaining('Backup plans use this target'),
          challenge,
        } as never,
      }),
    ]);
  });

  describe('while the server works', () => {
    const installing = loadSuccess({ request: overview, value: { ...OVERVIEW, toolsStatus: 'installing' } });

    beforeEach(() => {
      jest.useFakeTimers();
      requests.load.mockReturnValue(new Subject());
    });
    afterEach(() => jest.useRealTimers());

    it('reads the value again after five seconds', () => {
      actions$.next(installing);
      jest.advanceTimersByTime(4999);
      expect(results).toEqual([]);
      jest.advanceTimersByTime(1);
      expect(results).toEqual([load({ request: overview })]);
    });

    it('does not when everything is done, when somebody asked meanwhile or the view closed', () => {
      actions$.next(loadSuccess({ request: overview, value: OVERVIEW }));
      jest.advanceTimersByTime(20000);
      actions$.next(installing);
      actions$.next(load({ request: overview }));
      jest.advanceTimersByTime(20000);
      actions$.next(installing);
      actions$.next(closeView({ view: 'tab' }));
      jest.advanceTimersByTime(20000);
      expect(results).toEqual([]);
    });
  });
});
