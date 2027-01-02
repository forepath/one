import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_RULE_ACTION_LABELS, rulePortLabel, ruleState } from '../../labels/network-firewall.labels';
import {
  NETWORK_COLUMN_LABELS,
  NETWORK_FAMILY_LABELS,
  NETWORK_LABELS,
  NETWORK_LIST_LABELS,
  NETWORK_REMOVE_MENU,
  presetTitle,
} from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkChangeRequest, NetworkFirewallRule } from '../../types/network-manager.types';
import type { NetworkServiceRef } from '../../types/network-presets.types';
import { firewallFacts } from '../../utils/network-facts.utils';
import { formatRuleInterfaces } from '../../utils/network-format.utils';
import { NetworkEnableFirewallModalComponent } from '../network-enable-firewall-modal/network-enable-firewall-modal.component';
import { NetworkRuleModalComponent } from '../network-rule-modal/network-rule-modal.component';
import { NetworkServicePresetsComponent } from '../network-service-presets/network-service-presets.component';

/** Firewall of the server: state, presets and rules. */
@Component({
  selector: 'decabill-network-firewall',
  imports: [
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
    NetworkEnableFirewallModalComponent,
    NetworkRuleModalComponent,
    NetworkServicePresetsComponent,
  ],
  templateUrl: './network-firewall.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkFirewallComponent {
  private readonly facade = inject(NetworkManagerFacade);
  private readonly presets = viewChild(NetworkServicePresetsComponent);

  readonly ref = input.required<NetworkServiceRef>();
  readonly confirmationRequested = output<NetworkConfirmation>();

  protected readonly labels = NETWORK_LABELS;
  protected readonly title = NETWORK_LIST_LABELS.views.firewall;
  protected readonly presetTitle = presetTitle;
  protected readonly enableLabel = $localize`:@@network-manager-enableFirewall:Enable firewall`;
  protected readonly disableLabel = $localize`:@@network-manager-disableFirewall:Disable firewall`;
  protected readonly columns: FpcTableColumn<NetworkFirewallRule>[] = [
    { id: 'state', label: NETWORK_COLUMN_LABELS.state, type: 'state', state: ruleState },
    {
      id: 'action',
      label: $localize`:@@network-manager-colAction:Action`,
      value: (rule) => NETWORK_RULE_ACTION_LABELS[rule.action] ?? rule.action,
      required: true,
    },
    { id: 'port', label: NETWORK_COLUMN_LABELS.port, value: rulePortLabel, mono: true },
    {
      id: 'source',
      label: $localize`:@@network-manager-colSource:Source`,
      value: (rule) => rule.source ?? NETWORK_LABELS.any,
      mono: true,
    },
    {
      id: 'interface',
      label: NETWORK_COLUMN_LABELS.interface,
      value: (rule) => formatRuleInterfaces(rule, NETWORK_LABELS.any),
      mono: true,
      priority: 2,
    },
    {
      id: 'owner',
      label: NETWORK_COLUMN_LABELS.managedBy,
      value: (rule) => rule.owner?.label ?? rule.preset?.name ?? '',
      priority: 2,
    },
    {
      id: 'destination',
      label: $localize`:@@network-manager-colDestinationNetwork:Destination network`,
      value: (rule) => rule.destination ?? NETWORK_LABELS.any,
      mono: true,
      hidden: true,
    },
    {
      id: 'chain',
      label: $localize`:@@network-manager-colChain:Chain`,
      value: (rule) =>
        rule.chain === 'forward'
          ? $localize`:@@network-manager-chainForward:Forward`
          : $localize`:@@network-manager-chainInput:Incoming`,
      hidden: true,
    },
    {
      id: 'family',
      label: NETWORK_COLUMN_LABELS.family,
      value: (rule) => NETWORK_FAMILY_LABELS[rule.family] ?? rule.family,
      priority: 2,
    },
    {
      id: 'comment',
      label: $localize`:@@network-manager-colComment:Comment`,
      value: (rule) => rule.comment ?? '',
      priority: 3,
    },
    {
      id: 'raw',
      label: $localize`:@@network-manager-colRaw:Native rule`,
      value: (rule) => rule.raw,
      mono: true,
      hidden: true,
    },
  ];
  private readonly presetMenu: FpcMenuItem[] = [
    { id: 'preset', label: $localize`:@@network-manager-presetSwitches:Rules on this server`, icon: 'toggles' },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly writable = toSignal(this.facade.writable$, { initialValue: false });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  protected readonly pendingChange = toSignal(this.facade.pendingChange$, { initialValue: null });
  protected readonly facts = computed<FpcKeyValueItem[]>(() => {
    const overview = this.overview();

    return overview ? firewallFacts(overview) : [];
  });
  protected readonly ruleOpen = signal(false);
  protected readonly enableOpen = signal(false);

  protected readonly rowMenu = (rule: NetworkFirewallRule): FpcMenuItem[] => {
    if (rule.preset) return this.presetMenu;

    return this.writable() && rule.managed && !rule.protected && !rule.owner ? [...NETWORK_REMOVE_MENU] : [];
  };

  protected apply(change: NetworkChangeRequest): void {
    this.facade.apply(change);
  }

  protected chooseAction(rule: NetworkFirewallRule, action: string): void {
    if (action === 'preset' && rule.preset) this.presets()?.openSwitches(rule.preset.assignmentId);

    if (action !== 'delete') return;

    this.confirmationRequested.emit({
      title: $localize`:@@network-manager-removeRuleTitle:Remove firewall rule`,
      message: $localize`:@@network-manager-removeRuleText:The rule is removed from the server. The change is rolled back automatically if the server cannot be reached afterwards.`,
      confirmLabel: NETWORK_LABELS.remove,
      danger: true,
      run: () => this.apply({ type: 'deleteRule', ruleId: rule.id }),
    });
  }

  protected askToDisable(): void {
    this.confirmationRequested.emit({
      title: this.disableLabel,
      message: $localize`:@@network-manager-disableFirewallText:Incoming traffic is no longer filtered. The rules stay and apply again when the firewall is enabled.`,
      confirmLabel: this.disableLabel,
      danger: true,
      run: () => this.apply({ type: 'disableFirewall' }),
    });
  }
}
