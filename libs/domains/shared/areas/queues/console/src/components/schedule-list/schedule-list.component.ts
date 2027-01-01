import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID, output } from '@angular/core';
import type { QueueSchedule } from '@forepath/queues-api';
import {
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { scheduleStateLabel } from '../../labels/schedule-state.labels';
import { formatElapsedTime } from '../../utils/elapsed-time.utils';

@Component({
  selector: 'shared-schedule-list',
  imports: [FpcDataTableComponent, FpcDatePipe, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './schedule-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleListComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly schedules = input.required<readonly QueueSchedule[]>();
  readonly isStarting = input(false);
  /** The schedule to run now. */
  readonly started = output<QueueSchedule>();

  protected readonly title = $localize`:@@queues-schedules:Schedules`;
  protected readonly searchPlaceholder = $localize`:@@queues-searchSchedules:Search schedules`;
  protected readonly columns: FpcTableColumn<QueueSchedule>[] = [
    { id: 'state', label: $localize`:@@queues-colState:State`, type: 'state', state: scheduleStateLabel },
    {
      id: 'name',
      label: $localize`:@@queues-colSchedule:Schedule`,
      value: ({ name }) => name,
      required: true,
      mono: true,
      priority: 1,
    },
    { id: 'queue', label: $localize`:@@queues-colQueue:Queue`, value: ({ queue }) => queue, mono: true, priority: 2 },
    {
      id: 'interval',
      label: $localize`:@@queues-colInterval:Interval`,
      value: ({ everyMs, pattern }) => pattern ?? formatElapsedTime(everyMs, this.locale),
      priority: 1,
    },
    {
      id: 'last',
      label: $localize`:@@queues-colLastRun:Last run`,
      value: ({ lastRun }) => lastRun?.startedAt ?? '',
      priority: 2,
    },
    {
      id: 'duration',
      label: $localize`:@@queues-colDuration:Duration`,
      value: ({ lastRun }) =>
        lastRun ? formatElapsedTime(Date.parse(lastRun.finishedAt) - Date.parse(lastRun.startedAt), this.locale) : '',
      sortable: false,
      priority: 3,
    },
    {
      id: 'next',
      label: $localize`:@@queues-colNextRun:Next run`,
      value: ({ nextRunAt }) => nextRunAt ?? '',
      priority: 2,
    },
  ];

  protected readonly rowId = (schedule: QueueSchedule): string => schedule.name;

  protected readonly rowMenu = ({ isEnabled }: QueueSchedule): FpcMenuItem[] => [
    {
      id: 'run',
      label: $localize`:@@queues-runNow:Run now`,
      icon: 'play',
      disabled: !isEnabled || this.isStarting(),
    },
  ];
}
