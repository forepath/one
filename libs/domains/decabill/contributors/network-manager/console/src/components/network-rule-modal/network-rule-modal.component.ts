import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_RULE_ACTION_LABELS } from '../../labels/network-firewall.labels';
import { NETWORK_FAMILY_LABELS, NETWORK_LABELS } from '../../labels/network-manager.labels';
import type { NetworkRuleForm } from '../../types/network-manager-tab.types';
import type { NetworkChangeRequest, NetworkManagerOverview } from '../../types/network-manager.types';
import { unownedInterfaceNames } from '../../utils/network-format.utils';
import { choosesFamily, hasPort } from '../../utils/network-preset-forms.utils';
import { emptyRuleForm, isRuleFormValid, ruleInput } from '../../utils/network-rule-form.utils';

/** Dialog for a new firewall rule. */
@Component({
  selector: 'decabill-network-rule-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-rule-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkRuleModalComponent {
  readonly open = model(false);
  readonly overview = input.required<NetworkManagerOverview | null>();
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly title = NETWORK_LABELS.add.rule;
  protected readonly anyLabel = NETWORK_LABELS.any;
  protected readonly anyInterfaceLabel = $localize`:@@network-manager-anyInterface:Any interface`;
  protected readonly hasPort = hasPort;
  protected readonly choosesFamily = choosesFamily;
  protected readonly actionOptions = ['allow', 'deny', 'reject'].map((value) => ({
    value,
    label: NETWORK_RULE_ACTION_LABELS[value],
  }));
  protected readonly protocolOptions = [
    { value: 'tcp', label: 'TCP' },
    { value: 'udp', label: 'UDP' },
    { value: 'icmp', label: 'ICMP' },
    { value: 'gre', label: 'GRE' },
    { value: 'esp', label: 'ESP (IPsec)' },
    { value: 'any', label: $localize`:@@network-manager-protocolAny:Any protocol` },
  ];
  protected readonly familyOptions = ['both', 'ipv4', 'ipv6'].map((value) => ({
    value,
    label: NETWORK_FAMILY_LABELS[value],
  }));

  protected readonly interfaces = computed(() => unownedInterfaceNames(this.overview()));
  /** firewalld cannot filter by interface: the field is offered for ufw and nftables only. */
  protected readonly isInterfaceSupported = computed(() => this.overview()?.firewall.rulesBackend !== 'firewalld');
  /** Starts empty each time the dialog opens; the fields write into it. */
  protected readonly form = linkedSignal<boolean, NetworkRuleForm>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen || !previous ? emptyRuleForm() : previous.value),
  });

  protected isValid(): boolean {
    return isRuleFormValid(this.form(), this.interfaces());
  }

  protected submit(): void {
    if (!this.isValid()) return;

    this.submitted.emit({ type: 'createRule', rule: ruleInput(this.form(), this.isInterfaceSupported()) });
    this.open.set(false);
  }
}
