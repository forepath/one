import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { Store } from '@ngrx/store';
import { Observable, of, throwError, toArray } from 'rxjs';

import { ANTIVIRUS_FEATURE_KEY } from '../../constants/antivirus.constants';
import { AntivirusService } from '../../services/antivirus.service';
import { OVERVIEW, SCAN_ID } from '../../testing/antivirus.testing';
import { normalizeAntivirusError } from '../../utils/antivirus-errors.utils';

import {
  antivirusRequestFailure,
  antivirusRequestSuccess,
  enterAntivirus,
  loadAntivirusOverview,
  loadAntivirusOverviewFailure,
  loadAntivirusOverviewSuccess,
  loadAntivirusQuarantine,
  loadAntivirusScan,
  runAntivirusRequest,
  selectAntivirusSection,
} from './antivirus.actions';
import {
  loadAntivirusOnEnter$,
  loadAntivirusOverview$,
  loadAntivirusSectionOnSelect$,
  reloadAntivirusAfterRequest$,
  runAntivirusRequest$,
} from './antivirus.effects';
import { initialAntivirusState } from './antivirus.reducer';

describe('antivirusEffects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;
  let state: Record<string, unknown>;
  const run = <T>(effect: (actions: Observable<unknown>) => Observable<T>) =>
    TestBed.runInInjectionContext(() => effect(actions$ as never));

  beforeEach(() => {
    state = { ...initialAntivirusState, subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true };
    service = {
      getOverview: jest.fn().mockReturnValue(of(OVERVIEW)),
      startScan: jest.fn().mockReturnValue(of({ id: SCAN_ID })),
      updateSignatures: jest.fn(),
      install: jest.fn().mockReturnValue(of({ started: true })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$ as Observable<never>),
        { provide: AntivirusService, useValue: service },
        {
          provide: Store,
          useValue: {
            select: jest.fn((selector: (root: unknown) => unknown) => of(selector({ [ANTIVIRUS_FEATURE_KEY]: state }))),
          },
        },
      ],
    });
    TestBed.inject(Actions);
  });

  it('loads the overview on enter (admin routes in admin mode)', (done) => {
    actions$ = of(enterAntivirus({ subscriptionId: 'sub-1', itemId: 'item-1' }));
    run(loadAntivirusOnEnter$).subscribe((action) => {
      expect(action).toEqual(loadAntivirusOverview({}));
      done();
    });
  });

  it('maps overview results and failures', (done) => {
    actions$ = of(loadAntivirusOverview({}));
    run(loadAntivirusOverview$).subscribe((action) => {
      expect(action).toEqual(loadAntivirusOverviewSuccess({ overview: OVERVIEW }));
      expect(service['getOverview']).toHaveBeenCalledWith('sub-1', 'item-1', true);

      service['getOverview'].mockReturnValue(throwError(() => ({ error: { message: 'SSH down' } })));
      run(loadAntivirusOverview$).subscribe((failure) => {
        expect(failure).toEqual(loadAntivirusOverviewFailure({ error: 'SSH down' }));
        done();
      });
    });
  });

  it('loads scan details and the quarantine when they open', (done) => {
    actions$ = of(
      selectAntivirusSection({ selection: { type: 'status' } }),
      selectAntivirusSection({ selection: { type: 'scan', id: SCAN_ID } }),
      selectAntivirusSection({ selection: { type: 'quarantine' } }),
    );
    run(loadAntivirusSectionOnSelect$)
      .pipe(toArray())
      .subscribe((emitted) => {
        expect(emitted).toEqual([loadAntivirusScan({ scanId: SCAN_ID }), loadAntivirusQuarantine({})]);
        done();
      });
  });

  it('starts scans and opens them', (done) => {
    const request = { kind: 'startScan' as const, input: { target: 'full' as const } };

    actions$ = of(runAntivirusRequest({ request, key: 'scan' }));
    run(runAntivirusRequest$).subscribe((action) => {
      expect(action).toEqual(antivirusRequestSuccess({ request, scanId: SCAN_ID }));
      done();
    });
  });

  it('turns a failed signature update into an error with the last output lines', (done) => {
    service['updateSignatures'].mockReturnValue(
      of({ ok: false, performedAt: 'x', output: 'a\nb\nc\nd: 429 Too Many Requests\n' }),
    );
    actions$ = of(runAntivirusRequest({ request: { kind: 'updateSignatures' }, key: 'signatures' }));
    run(runAntivirusRequest$).subscribe((action) => {
      expect(action.type).toBe(antivirusRequestFailure.type);
      expect((action as { error: string }).error).toContain('429 Too Many Requests');
      done();
    });
  });

  it('reloads the overview and the open scan after a request', (done) => {
    state = { ...state, selection: { type: 'scan', id: SCAN_ID } };
    actions$ = of(antivirusRequestSuccess({ request: { kind: 'install' } }));
    run(reloadAntivirusAfterRequest$)
      .pipe(toArray())
      .subscribe((emitted) => {
        expect(emitted).toEqual([
          loadAntivirusOverview({ silent: true }),
          loadAntivirusScan({ scanId: SCAN_ID, silent: true }),
        ]);
        done();
      });
  });

  it('normalizes errors', () => {
    expect(normalizeAntivirusError({ error: { message: ['first', 'second'] } })).toBe('first');
    expect(normalizeAntivirusError(new Error('plain'))).toBe('plain');
    expect(normalizeAntivirusError(42)).toBe('An unexpected error occurred');
  });
});
