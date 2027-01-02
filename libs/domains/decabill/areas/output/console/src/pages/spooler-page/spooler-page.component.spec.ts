import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { SpoolJob } from '@decabill/output-api';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, EMPTY, of } from 'rxjs';

import { SpoolJobsFacade } from '../../state/spool-jobs/spool-jobs.facade';

import { SpoolerPageComponent } from './spooler-page.component';

const job = (id: string, patch: Partial<SpoolJob> = {}): SpoolJob =>
  ({
    id,
    kind: 'print.inventory_labels',
    status: 'completed',
    outputTarget: 'download',
    title: `Labels ${id}`,
    documentType: null,
    documentId: null,
    attempts: 1,
    error: null,
    hasFile: true,
    fileName: `${id}.pdf`,
    fileSize: 4,
    externalLetterId: null,
    canRetry: false,
    canCancel: false,
    createdByUserId: null,
    createdAt: '2026-11-25T10:00:00Z',
    startedAt: null,
    finishedAt: '2026-11-25T10:00:05Z',
    ...patch,
  }) as SpoolJob;

describe('SpoolerPageComponent', () => {
  const create = () => {
    const changing = new BehaviorSubject(false);
    const changeError = new BehaviorSubject<string | null>(null);
    const facade = {
      getItems$: () => of([job('j1')]),
      getTotal$: () => of(1),
      getLoading$: () => of(false),
      getError$: () => of(null),
      getChanging$: () => changing,
      getChangeError$: () => changeError,
      loadPage: jest.fn(),
      reload: jest.fn(),
      retry: jest.fn(),
      cancel: jest.fn(),
      downloadFile: jest.fn(() => of(new Blob(['%PDF']))),
    };
    const notify = { success: jest.fn(), error: jest.fn() };
    const live = { watch: jest.fn(() => EMPTY) };

    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SpoolJobsFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: LiveConnection, useValue: live },
      ],
    });

    const fixture = TestBed.createComponent(SpoolerPageComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, facade, notify, live, changing, changeError };
  };

  it('loads the page of the chosen state and follows the jobs live', () => {
    const { fixture, component, facade, live } = create();

    TestBed.tick();
    expect(facade.loadPage).toHaveBeenLastCalledWith({ page: 1, pageSize: 25 });
    expect(JSON.stringify(live.watch.mock.calls)).toContain('spool-jobs');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Labels j1');

    component.onViewSelect({ id: 'failed', name: 'Failed' });
    TestBed.tick();
    expect(facade.loadPage).toHaveBeenLastCalledWith({ page: 1, pageSize: 25, status: 'failed' });
  });

  it('offers download, retry and cancel only where the job allows it', () => {
    const { component } = create();
    const failed = job('j2', { status: 'failed', hasFile: false, canRetry: true, error: 'Chromium crashed' });
    const queued = job('j3', { status: 'queued', hasFile: false, canCancel: true });
    const enabled = (row: SpoolJob) =>
      component
        .rowMenu(row)
        .filter((item) => !item.disabled)
        .map((item) => item.id);

    expect(enabled(job('j1'))).toEqual(['download', 'copy-id']);
    expect(enabled(failed)).toEqual(['retry', 'copy-id']);
    expect(enabled(queued)).toEqual(['cancel', 'copy-id']);
    expect(component.rowInlineActions(failed)).toEqual([]);
    expect(component.columns[0].state?.(failed)?.label).toBe('Failed');
  });

  it('downloads files, retries, and says why a job was not cancelled', () => {
    const { component, facade, notify, changing, changeError } = create();

    component.onRowAction(job('j1'), 'download');
    expect(facade.downloadFile).toHaveBeenCalledWith('j1');

    component.onRowAction(job('j2', { status: 'failed', canRetry: true }), 'retry');
    expect(facade.retry).toHaveBeenCalledWith('j2');
    changing.next(true);
    changing.next(false);
    expect(notify.success).toHaveBeenCalledWith('The job was queued again.');

    component.onRowAction(job('j3', { status: 'queued', canCancel: true }), 'cancel');
    expect(facade.cancel).toHaveBeenCalledWith('j3');
    changing.next(true);
    changeError.next('Only queued spool jobs can be cancelled');
    changing.next(false);
    expect(notify.error).toHaveBeenCalledWith('Only queued spool jobs can be cancelled');
  });

  it('asks for nothing that the job does not allow', () => {
    const { component, facade } = create();

    component.onRowAction(job('j4', { canRetry: false }), 'retry');
    component.onRowAction(job('j4', { canCancel: false }), 'cancel');

    expect(facade.retry).not.toHaveBeenCalled();
    expect(facade.cancel).not.toHaveBeenCalled();
  });
});
