import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_COLUMN_LABELS, NETWORK_FAMILY_LABELS, NETWORK_LIST_LABELS } from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkPolicyRule } from '../../types/network-manager.types';

/** Policy rules: which routing table the server uses for which traffic. */
@Component({
  selector: 'decabill-network-policy',
  imports: [FpcDataTableComponent, FpcEmptyStateComponent, FpcPanelComponent, FpcPanelGridComponent],
  templateUrl: './network-policy.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPolicyComponent {
  private readonly facade = inject(NetworkManagerFacade);

  protected readonly title = NETWORK_LIST_LABELS.views.policy;
  protected readonly columns: FpcTableColumn<NetworkPolicyRule>[] = [
    {
      id: 'priority',
      label: $localize`:@@network-manager-colPriority:Priority`,
      value: (rule) => rule.priority ?? '-',
      required: true,
    },
    {
      id: 'selector',
      label: $localize`:@@network-manager-colSelector:Selector`,
      value: (rule) => rule.selector,
      mono: true,
    },
    { id: 'table', label: $localize`:@@network-manager-colTable:Table`, value: (rule) => rule.table },
    { id: 'family', label: NETWORK_COLUMN_LABELS.family, value: (rule) => NETWORK_FAMILY_LABELS[rule.family] },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });

  protected readonly rowId = (rule: NetworkPolicyRule): string =>
    `${rule.family}/${rule.priority}/${rule.selector}/${rule.table}`;
}
