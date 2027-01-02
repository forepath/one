import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { SPOOL_JOBS_AREA, type SpoolJob, type SpoolJobStatus } from '@decabill/output-api';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_CANCEL, DB_DL_DOWNLOAD, DB_DL_RETRY, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { NotifyService, watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcPageHeaderComponent,
  fpcServerPaging,
  FpcTableCellDirective,
  type FpcTableColumn,
  type FpcTableView,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { SPOOL_JOB_KIND_LABELS, SPOOL_JOB_STATES, SPOOL_OUTPUT_TARGET_LABELS } from '../../labels/spool-jobs.labels';
import { SpoolJobsFacade } from '../../state/spool-jobs/spool-jobs.facade';

/** Printouts, exports and sent documents, with their files as long as these are kept. */
@Component({
  selector: 'framework-spooler-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcDataTableComponent, FpcEmptyStateComponent, FpcPageHeaderComponent, FpcTableCellDirective],
  templateUrl: './spooler-page.component.html',
})
export class SpoolerPageComponent {
  private readonly facade = inject(SpoolJobsFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);
  /** Which button was pressed last, for the message afterwards. */
  private lastChange: 'retry' | 'cancel' = 'retry';

  readonly pageTitle = $localize`:@@output-jobs-title:Spooler`;
  readonly views: FpcTableView[] = [
    { id: 'all', name: $localize`:@@output-jobs-viewAll:All` },
    { id: 'queued', name: SPOOL_JOB_STATES.queued.label },
    { id: 'processing', name: SPOOL_JOB_STATES.processing.label },
    { id: 'completed', name: SPOOL_JOB_STATES.completed.label },
    { id: 'failed', name: SPOOL_JOB_STATES.failed.label },
    { id: 'cancelled', name: SPOOL_JOB_STATES.cancelled.label },
  ];
  readonly activeView = signal<string>('all');
  readonly items = toSignal(this.facade.getItems$(), { initialValue: [] as SpoolJob[] });
  readonly total = toSignal(this.facade.getTotal$(), { initialValue: 0 });
  readonly loading = toSignal(this.facade.getLoading$(), { initialValue: false });
  readonly error = toSignal(this.facade.getError$(), { initialValue: null });

  readonly paging = fpcServerPaging(
    ({ page, pageSize }) => {
      const view = this.activeView();

      this.facade.loadPage({ page, pageSize, ...(view === 'all' ? {} : { status: view as SpoolJobStatus }) });
    },
    { url: '', filters: () => [this.activeView()] },
  );

  readonly columns: FpcTableColumn<SpoolJob>[] = [
    {
      id: 'status',
      label: $localize`:@@output-jobs-colStatus:Status`,
      type: 'state',
      state: (job) => SPOOL_JOB_STATES[job.status],
    },
    {
      id: 'title',
      label: $localize`:@@output-jobs-colJob:Job`,
      value: (job) => job.title,
      required: true,
      priority: 1,
    },
    {
      id: 'kind',
      label: $localize`:@@output-jobs-colKind:Type`,
      value: (job) => SPOOL_JOB_KIND_LABELS[job.kind] ?? job.kind,
      priority: 2,
    },
    {
      id: 'target',
      label: $localize`:@@output-jobs-colTarget:Output`,
      value: (job) => SPOOL_OUTPUT_TARGET_LABELS[job.outputTarget] ?? job.outputTarget,
      priority: 2,
    },
    {
      id: 'created',
      label: $localize`:@@output-jobs-colCreated:Created`,
      value: (job) => job.createdAt,
      priority: 1,
    },
    {
      id: 'finished',
      label: $localize`:@@output-jobs-colFinished:Finished`,
      value: (job) => job.finishedAt ?? '',
      priority: 3,
    },
    {
      id: 'attempts',
      label: $localize`:@@output-jobs-colAttempts:Attempts`,
      value: (job) => job.attempts,
      align: 'end',
      priority: 3,
    },
    {
      id: 'error',
      label: $localize`:@@output-jobs-colError:Error`,
      value: (job) => job.error ?? '',
      priority: 2,
    },
  ];

  constructor() {
    liveReload(SPOOL_JOBS_AREA, () => this.facade.reload());
    watchMutationFeedback({
      loading$: this.facade.getChanging$(),
      error$: this.facade.getChangeError$(),
      notify: this.notify,
      destroyRef: this.destroyRef,
      success: () =>
        this.lastChange === 'retry'
          ? $localize`:@@output-jobs-retried:The job was queued again.`
          : $localize`:@@output-jobs-cancelled:The job was cancelled.`,
    });
  }

  readonly rowInlineActions = (job: SpoolJob): FpcMenuItem[] =>
    job.hasFile ? [{ id: 'download', label: DB_DL_DOWNLOAD, icon: 'download' }] : [];
  readonly rowMenu = (job: SpoolJob): FpcMenuItem[] => [
    { id: 'download', label: DB_DL_DOWNLOAD, icon: 'download', disabled: !job.hasFile },
    { id: 'retry', label: DB_DL_RETRY, icon: 'arrow-clockwise', disabled: !job.canRetry },
    { id: 'cancel', label: DB_DL_CANCEL, icon: 'x-circle', disabled: !job.canCancel },
    dbCopyIdItem(),
  ];

  onViewSelect(view: FpcTableView): void {
    this.activeView.set(view.id);
  }

  onRowAction(job: SpoolJob, action: string): void {
    if (action === 'download' && job.hasFile) this.download(job);
    else if (action === 'retry' && job.canRetry) this.retry(job);
    else if (action === 'cancel' && job.canCancel) this.cancel(job);
    else if (action === 'copy-id') fpcCopyText(job.id);
  }

  formatDate(value: string | null): string {
    return formatBillingDateTime(value);
  }

  private download(job: SpoolJob): void {
    this.facade
      .downloadFile(job.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => saveFile(blob, job.fileName ?? `${job.id}.pdf`),
        error: (error: unknown) => this.notify.error(error),
      });
  }

  private retry({ id }: SpoolJob): void {
    this.lastChange = 'retry';
    this.facade.retry(id);
  }

  private cancel({ id }: SpoolJob): void {
    this.lastChange = 'cancel';
    this.facade.cancel(id);
  }
}
