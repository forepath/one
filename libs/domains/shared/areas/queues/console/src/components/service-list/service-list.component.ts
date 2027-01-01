import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID } from '@angular/core';
import type { ServiceWaitingLine } from '@forepath/queues-api';
import { serviceNameLabel, serviceRoleLabel, serviceStateLabel } from '@forepath/shared/frontend/data-access-updates';
import {
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { formatAge } from '../../utils/elapsed-time.utils';
import type { ServiceRow } from '../../utils/service-rows.utils';

@Component({
  selector: 'shared-service-list',
  imports: [FpcDataTableComponent, FpcDatePipe, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './service-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceListComponent {
  private readonly locale = inject(LOCALE_ID);

  readonly services = input.required<readonly ServiceRow[]>();

  protected readonly title = $localize`:@@queues-services:Services`;
  protected readonly searchPlaceholder = $localize`:@@queues-searchServices:Search services`;
  protected readonly columns: FpcTableColumn<ServiceRow>[] = [
    {
      id: 'state',
      label: $localize`:@@queues-colState:State`,
      type: 'state',
      state: ({ state }) => serviceStateLabel(state),
    },
    {
      id: 'name',
      label: $localize`:@@queues-colService:Service`,
      value: ({ name, label }) => (label ? `${serviceNameLabel(name)} (${label})` : serviceNameLabel(name)),
      required: true,
      priority: 1,
    },
    {
      id: 'role',
      label: $localize`:@@queues-colRole:Role`,
      value: ({ role }) => (role ? serviceRoleLabel(role) : ''),
      priority: 2,
    },
    { id: 'details', label: $localize`:@@queues-colDetails:Details`, sortable: false, priority: 1 },
    { id: 'version', label: $localize`:@@queues-colVersion:Version`, value: ({ version }) => version, priority: 3 },
    {
      id: 'seen',
      label: $localize`:@@queues-colLastSeen:Last seen`,
      value: ({ lastSeenAt }) => lastSeenAt ?? '',
      priority: 2,
    },
  ];

  /** The names come from the manager. An unknown one is shown as it is. */
  protected waitingText({ name, waiting, oldestWaitingSince }: ServiceWaitingLine): string {
    const line = this.lineName(name);
    const age = formatAge(oldestWaitingSince, this.locale);

    return age
      ? $localize`:@@queues-waitingLineSince:${line}:LINE:: ${waiting}:COUNT: waiting, the longest for ${age}:AGE:`
      : $localize`:@@queues-waitingLine:${line}:LINE:: ${waiting}:COUNT: waiting`;
  }

  private lineName(name: string): string {
    switch (name) {
      case 'chats':
        return $localize`:@@queues-lineChats:Chats`;
      case 'opencode':
        return $localize`:@@queues-lineOpencode:OpenCode changes`;
      default:
        return name;
    }
  }
}
