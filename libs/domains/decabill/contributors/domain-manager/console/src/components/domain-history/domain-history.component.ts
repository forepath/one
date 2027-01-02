import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  DOMAIN_HISTORY_LABEL,
  domainOperationLabel,
  domainOperationStatusLabel,
  domainProblemLabel,
} from '../../labels/domain-manager.labels';
import type { DomainOperation } from '../../types/domain-manager.types';
import { formatDomainDateTime } from '../../utils/domain-dates.utils';
import { domainOperationTone } from '../../utils/domain-tones.utils';

/** Everything that was ordered at the registrar for a domain. */
@Component({
  selector: 'decabill-domain-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcBadgeComponent, FpcDataTableComponent, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './domain-history.component.html',
  host: { class: 'd-block' },
})
export class DomainHistoryComponent {
  readonly operations = input.required<DomainOperation[]>();

  readonly label = DOMAIN_HISTORY_LABEL;
  readonly columns: FpcTableColumn<DomainOperation>[] = [
    {
      id: 'kind',
      label: $localize`:@@domain-manager-colOperation:Order`,
      value: (row) => domainOperationLabel(row.kind),
      required: true,
    },
    {
      id: 'status',
      label: $localize`:@@domain-manager-colStatus:Status`,
      value: (row) => domainOperationStatusLabel(row.status),
    },
    {
      id: 'reason',
      label: $localize`:@@domain-manager-colReason:Reason`,
      value: (row) => domainProblemLabel(row.errorCode) ?? '-',
      priority: 1,
    },
    {
      id: 'date',
      label: $localize`:@@domain-manager-colDate:Date`,
      value: (row) => formatDomainDateTime(row.updatedAt),
    },
  ];
  readonly statusTone = domainOperationTone;
  readonly statusLabel = domainOperationStatusLabel;
}
