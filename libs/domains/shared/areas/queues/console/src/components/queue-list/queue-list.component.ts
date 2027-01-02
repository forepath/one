import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID } from '@angular/core';
import type { QueueSummary } from '@forepath/queues-api';
import {
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { queueStateLabel } from '../../labels/queue-state.labels';
import { formatAge } from '../../utils/elapsed-time.utils';

@Component({
  selector: 'shared-queue-list',
  imports: [FpcDataTableComponent, FpcDatePipe, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './queue-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueueListComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly queues = input.required<readonly QueueSummary[]>();
  /** Address of the jobs of a queue. */
  readonly link = input.required<(queue: QueueSummary) => string>();

  protected readonly title = $localize`:@@queues-title:Queues`;
  protected readonly searchPlaceholder = $localize`:@@queues-searchQueues:Search queues`;
  protected readonly columns: FpcTableColumn<QueueSummary>[] = [
    { id: 'state', label: $localize`:@@queues-colState:State`, type: 'state', state: queueStateLabel },
    {
      id: 'name',
      label: $localize`:@@queues-colQueue:Queue`,
      value: ({ name }) => name,
      required: true,
      mono: true,
      priority: 1,
    },
    this.countColumn('waiting', $localize`:@@queues-stateWaiting:Waiting`),
    this.countColumn('active', $localize`:@@queues-stateActive:Running`),
    this.countColumn('delayed', $localize`:@@queues-stateDelayed:Delayed`),
    this.countColumn('failed', $localize`:@@queues-stateFailed:Failed`),
    {
      id: 'oldest',
      label: $localize`:@@queues-colOldest:Longest wait`,
      value: ({ oldestWaitingSince }) => oldestWaitingSince ?? '',
      priority: 2,
    },
    {
      id: 'workers',
      label: $localize`:@@queues-colWorkers:Workers`,
      value: ({ workers }) => workers,
      align: 'end',
      priority: 2,
    },
  ];

  protected readonly rowId = (queue: QueueSummary): string => queue.name;
  protected age(since: string | null): string {
    return formatAge(since, this.locale) || '—';
  }

  private countColumn(state: keyof QueueSummary['counts'], label: string): FpcTableColumn<QueueSummary> {
    return { id: state, label, value: ({ counts }) => counts[state], align: 'end', priority: 1 };
  }
}
