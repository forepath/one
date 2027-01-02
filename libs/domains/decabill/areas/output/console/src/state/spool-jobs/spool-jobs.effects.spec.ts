import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import type { Action } from '@ngrx/store';
import { provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, type Observable, of, throwError } from 'rxjs';

import { SpoolJobsService } from '../../services/spool-jobs.service';

import {
  cancelSpoolJob,
  changeSpoolJobFailure,
  changeSpoolJobSuccess,
  loadSpoolJobs,
  loadSpoolJobsFailure,
  loadSpoolJobsSuccess,
  retrySpoolJob,
} from './spool-jobs.actions';
import { changeSpoolJob$, loadSpoolJobs$, reloadChangedSpoolJobs$ } from './spool-jobs.effects';
import { selectSpoolJobsPage } from './spool-jobs.selectors';

describe('effects of the jobs', () => {
  const service = { list: jest.fn(), retry: jest.fn(), cancel: jest.fn() };
  const run = (effect: () => Observable<Action>, action: Action): Promise<Action> => {
    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => of(action)),
        provideMockStore({
          selectors: [{ selector: selectSpoolJobsPage, value: { status: 'failed', page: 2, pageSize: 25 } }],
        }),
        { provide: SpoolJobsService, useValue: service },
      ],
    });

    return TestBed.runInInjectionContext(() => firstValueFrom(effect()));
  };

  beforeEach(() => jest.clearAllMocks());

  it('load one page', async () => {
    service.list.mockReturnValue(of({ items: [{ id: 'j1' }], total: 26 }));

    await expect(
      run(() => loadSpoolJobs$(), loadSpoolJobs({ status: 'failed', page: 2, pageSize: 25 })),
    ).resolves.toEqual(loadSpoolJobsSuccess({ items: [{ id: 'j1' }] as never, total: 26 }));
    expect(service.list).toHaveBeenCalledWith({ status: 'failed', limit: 25, offset: 25 });
  });

  it('keep the reason of a failure', async () => {
    service.list.mockReturnValue(throwError(() => ({ error: { message: 'down' } })));

    await expect(run(() => loadSpoolJobs$(), loadSpoolJobs({ page: 1, pageSize: 25 }))).resolves.toEqual(
      loadSpoolJobsFailure({ error: 'down' }),
    );
  });

  it('retry a job', async () => {
    service.retry.mockReturnValue(of({}));

    await expect(run(() => changeSpoolJob$(), retrySpoolJob({ id: 'j1' }))).resolves.toEqual(changeSpoolJobSuccess());
    expect(service.retry).toHaveBeenCalledWith('j1');
  });

  it('say why a job could not be cancelled', async () => {
    service.cancel.mockReturnValue(throwError(() => ({ error: { message: 'It runs' } })));

    await expect(run(() => changeSpoolJob$(), cancelSpoolJob({ id: 'j1' }))).resolves.toEqual(
      changeSpoolJobFailure({ error: 'It runs' }),
    );
  });

  it('load the same page again after a change', async () => {
    await expect(run(() => reloadChangedSpoolJobs$(), changeSpoolJobSuccess())).resolves.toEqual(
      loadSpoolJobs({ status: 'failed', page: 2, pageSize: 25, isQuiet: true }),
    );
  });
});
