import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import { MAX_PRESET_RULES } from '../../constants/network-presets.constants';
import { presetRuleLabel, ruleActionLabels, ruleProtocolLabels } from '../../labels/network-presets.labels';
import type { PresetForm, PresetRuleForm } from '../../types/network-preset-forms.types';
import { choosesFamily, hasPort, newPresetRule } from '../../utils/network-preset-forms.utils';

/** Rules of a firewall preset. Edits the form in place. */
@Component({
  selector: 'decabill-network-preset-rules',
  imports: [
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './network-preset-rules.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPresetRulesComponent {
  readonly form = input.required<Pick<PresetForm, 'rules'>>();
  readonly readOnly = input(false, { transform: booleanAttribute });

  protected readonly maxRules = MAX_PRESET_RULES;
  protected readonly hasPort = hasPort;
  protected readonly choosesFamily = choosesFamily;
  protected readonly newRule = newPresetRule;
  protected readonly actions = Object.entries(ruleActionLabels());
  protected readonly protocols = Object.entries(ruleProtocolLabels());
  protected readonly t = {
    rules: $localize`:@@network-manager-rulesTitle:Rules`,
    rulesHint: $localize`:@@network-manager-presetRulesHint:SSH and the node agent stay reachable whatever the rules say.`,
    addRule: $localize`:@@network-manager-addRule:Add rule`,
    noRules: $localize`:@@network-manager-noRules:No firewall rules.`,
    action: $localize`:@@network-manager-colAction:Action`,
    protocol: $localize`:@@network-manager-colProtocol:Protocol`,
    port: $localize`:@@network-manager-colPort:Port`,
    source: $localize`:@@network-manager-colSource:Source`,
    destination: $localize`:@@network-manager-colDestination:Destination`,
    interface: $localize`:@@network-manager-colInterface:Interface`,
    family: $localize`:@@network-manager-colFamily:Family`,
    familyBoth: $localize`:@@network-manager-familyBoth:IPv4 and IPv6`,
    comment: $localize`:@@network-manager-colComment:Comment`,
    any: $localize`:@@network-manager-any:Any`,
    allPorts: $localize`:@@network-manager-allPorts:All`,
    enabled: $localize`:@@network-manager-ruleEnabled:Switched on`,
  };

  protected readonly ruleLabel = (rule: PresetRuleForm): string => presetRuleLabel(rule);
}
