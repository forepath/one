import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom, of } from 'rxjs';

import { SpoolJobsService } from '../../services/spool-jobs.service';

import { cancelSpoolJob, loadSpoolJobs, retrySpoolJob } from './spool-jobs.actions';
import { SpoolJobsFacade } from './spool-jobs.facade';
import { initialSpoolJobsState, SPOOL_JOBS_STATE } from './spool-jobs.reducer';

describe('SpoolJobsFacade', () => {
  const file = new Blob(['%PDF']);
  let facade: SpoolJobsFacade;
  let dispatch: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SpoolJobsFacade,
        provideMockStore({
          initialState: {
            [SPOOL_JOBS_STATE]: {
              ...initialSpoolJobsState,
              items: [{ id: 'j1' }],
              total: 30,
              status: 'failed',
              page: 2,
              changeError: 'too late',
            },
          },
        }),
        { provide: SpoolJobsService, useValue: { downloadFile: () => of(file) } },
      ],
    });
    facade = TestBed.inject(SpoolJobsFacade);
    dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');
  });

  it('shows the state', async () => {
    await expect(firstValueFrom(facade.getItems$())).resolves.toEqual([{ id: 'j1' }]);
    await expect(firstValueFrom(facade.getTotal$())).resolves.toBe(30);
    await expect(firstValueFrom(facade.getLoading$())).resolves.toBe(false);
    await expect(firstValueFrom(facade.getError$())).resolves.toBeNull();
    await expect(firstValueFrom(facade.getChanging$())).resolves.toBe(false);
    await expect(firstValueFrom(facade.getChangeError$())).resolves.toBe('too late');
  });

  it('loads a page and the same page again', () => {
    facade.loadPage({ page: 1, pageSize: 50 });
    facade.reload();

    expect(dispatch.mock.calls).toEqual([
      [loadSpoolJobs({ page: 1, pageSize: 50 })],
      [loadSpoolJobs({ status: 'failed', page: 2, pageSize: 25, isQuiet: true })],
    ]);
  });

  it('retries, cancels and downloads', async () => {
    facade.retry('j1');
    facade.cancel('j2');

    expect(dispatch.mock.calls).toEqual([[retrySpoolJob({ id: 'j1' })], [cancelSpoolJob({ id: 'j2' })]]);
    await expect(firstValueFrom(facade.downloadFile('j1'))).resolves.toBe(file);
  });
});
