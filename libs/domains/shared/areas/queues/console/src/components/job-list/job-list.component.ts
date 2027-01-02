import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { QueueJob, QueueJobState } from '@forepath/queues-api';
import {
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { JOB_STATES, jobStateLabel } from '../../labels/job-state.labels';
import { formatElapsedTime } from '../../utils/elapsed-time.utils';

@Component({
  selector: 'shared-job-list',
  imports: [
    FormsModule,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './job-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobListComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly jobs = input.required<readonly QueueJob[]>();
  readonly total = input.required<number>();
  readonly isLoading = input(false);
  readonly state = model<QueueJobState | null>(null);
  readonly name = model('');
  readonly page = model(1);
  readonly pageSize = model(50);
  readonly opened = output<QueueJob>();
  readonly retried = output<QueueJob>();

  protected readonly title = $localize`:@@queues-jobs:Jobs`;
  protected readonly searchPlaceholder = $localize`:@@queues-searchJobs:Search by name`;
  protected readonly stateLabel = $localize`:@@queues-colState:State`;
  protected readonly states = JOB_STATES.map((state) => ({ id: state, label: jobStateLabel(state).label }));
  protected readonly columns: FpcTableColumn<QueueJob>[] = [
    {
      id: 'state',
      label: this.stateLabel,
      type: 'state',
      state: ({ state }) => jobStateLabel(state),
      sortable: false,
    },
    {
      id: 'name',
      label: $localize`:@@queues-colJob:Job`,
      value: ({ name }) => name,
      required: true,
      mono: true,
      sortable: false,
      priority: 1,
    },
    { id: 'for', label: $localize`:@@queues-colFields:For`, sortable: false, priority: 2 },
    {
      id: 'attempts',
      label: $localize`:@@queues-colAttempts:Attempts`,
      value: ({ attemptsMade, maxAttempts }) => `${attemptsMade} / ${maxAttempts}`,
      sortable: false,
      align: 'end',
      priority: 2,
    },
    { id: 'start', label: $localize`:@@queues-colStart:Start`, sortable: false, priority: 1 },
    {
      id: 'duration',
      label: $localize`:@@queues-colDuration:Duration`,
      value: ({ durationMs }) => formatElapsedTime(durationMs, this.locale),
      sortable: false,
      priority: 2,
    },
    { id: 'error', label: $localize`:@@queues-colError:Error`, sortable: false, priority: 1 },
  ];

  protected readonly rowMenu = ({ state }: QueueJob): FpcMenuItem[] => [
    { id: 'open', label: $localize`:@@queues-showDetails:Show details`, icon: 'info-circle' },
    ...(state === 'failed' ? [{ id: 'retry', label: $localize`:@@queues-retry:Retry`, icon: 'arrow-repeat' }] : []),
  ];

  protected fields({ fields }: QueueJob): string {
    return Object.values(fields)
      .filter((value) => value !== null && value !== '')
      .join(', ');
  }

  protected selectState(state: string): void {
    this.state.set((state || null) as QueueJobState | null);
  }
}
