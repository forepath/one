import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { NetworkIpsFieldsComponent } from '../network-ips-fields/network-ips-fields.component';
import {
  MAX_PRESET_RULES,
  choosesFamily,
  hasPort,
  ipsSettings,
  isIpsFormValid,
  isPresetRuleValid,
  newPresetRule,
  presetForm,
  presetRuleInput,
  type PresetRuleForm,
} from '../network-preset-forms.utils';
import { networkErrorMessage, presetRuleLabel, ruleActionLabels, ruleProtocolLabels } from '../network-presets.labels';
import { NetworkPresetsService } from '../network-presets.service';
import type { NetworkPreset, NetworkPresetKind } from '../network-presets.types';

/** Creates or edits a preset; provided presets open read-only for customers. */
@Component({
  selector: 'framework-network-preset-modal',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
    NetworkIpsFieldsComponent,
  ],
  templateUrl: './network-preset-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkPresetModalComponent {
  private readonly service = inject(NetworkPresetsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly kind = input.required<NetworkPresetKind>();
  /** Null: a new preset. */
  readonly preset = input<NetworkPreset | null>(null);
  readonly adminMode = input(false, { transform: booleanAttribute });
  readonly saved = output<NetworkPreset>();

  readonly maxRules = MAX_PRESET_RULES;
  readonly hasPort = hasPort;
  readonly choosesFamily = choosesFamily;
  readonly newRule = newPresetRule;
  readonly actions = Object.entries(ruleActionLabels());
  readonly protocols = Object.entries(ruleProtocolLabels());
  readonly t = {
    create: $localize`:@@featureNetworkManager-createPreset:Create preset`,
    edit: $localize`:@@featureNetworkManager-editPreset:Edit preset`,
    general: $localize`:@@featureNetworkManager-general:General`,
    name: $localize`:@@featureNetworkManager-colName:Name`,
    description: $localize`:@@featureNetworkManager-description:Description`,
    customer: $localize`:@@featureNetworkManager-customer:Customer`,
    customerHint: $localize`:@@featureNetworkManager-presetCustomerHint:Leave empty to provide the preset to every customer. Customers can use it, but not change it.`,
    readOnly: $localize`:@@featureNetworkManager-presetReadOnly:This preset is provided for you. You can use it, but not change it.`,
    settings: $localize`:@@featureNetworkManager-settings:Settings`,
    rules: $localize`:@@featureNetworkManager-rulesTitle:Rules`,
    rulesHint: $localize`:@@featureNetworkManager-presetRulesHint:SSH and the node agent stay reachable whatever the rules say.`,
    addRule: $localize`:@@featureNetworkManager-addRule:Add rule`,
    noRules: $localize`:@@featureNetworkManager-noRules:No firewall rules.`,
    action: $localize`:@@featureNetworkManager-colAction:Action`,
    protocol: $localize`:@@featureNetworkManager-colProtocol:Protocol`,
    port: $localize`:@@featureNetworkManager-colPort:Port`,
    source: $localize`:@@featureNetworkManager-colSource:Source`,
    destination: $localize`:@@featureNetworkManager-colDestination:Destination`,
    interface: $localize`:@@featureNetworkManager-colInterface:Interface`,
    family: $localize`:@@featureNetworkManager-colFamily:Family`,
    familyBoth: $localize`:@@featureNetworkManager-familyBoth:IPv4 and IPv6`,
    comment: $localize`:@@featureNetworkManager-colComment:Comment`,
    any: $localize`:@@featureNetworkManager-any:Any`,
    allPorts: $localize`:@@featureNetworkManager-allPorts:All`,
    enabled: $localize`:@@featureNetworkManager-ruleEnabled:Switched on`,
    rolloutHint: $localize`:@@featureNetworkManager-presetRolloutHint:Changes are applied to the services with this preset one after another. Services with switched rules wait for a confirmation.`,
    save: $localize`:@@featureNetworkManager-save:Save`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = signal(presetForm(null));
  readonly readOnly = computed(() => this.preset()?.readOnly ?? false);
  readonly title = computed(() => {
    const preset = this.preset();

    if (!preset) return this.t.create;

    return preset.readOnly ? preset.name : this.t.edit;
  });
  readonly serviceCount = computed(() =>
    Object.values(this.preset()?.assignmentCounts ?? {}).reduce((sum, count) => sum + count, 0),
  );

  readonly ruleLabel = (rule: PresetRuleForm) => presetRuleLabel(rule);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const preset = this.preset();

      untracked(() => {
        this.form.set(presetForm(preset));
        this.error.set(null);
      });
    });
  }

  canSave(): boolean {
    const form = this.form();

    return (
      !!form.name.trim() && (this.kind() === 'ips' ? isIpsFormValid(form.ips) : form.rules.every(isPresetRuleValid))
    );
  }

  save(): void {
    if (!this.canSave() || this.readOnly()) return;

    const preset = this.preset();
    const form = this.form();
    const content = {
      name: form.name.trim(),
      description: form.description.trim(),
      ...(this.kind() === 'ips' ? { ips: ipsSettings(form.ips) } : { rules: form.rules.map(presetRuleInput) }),
    };
    const request = preset
      ? this.service.updatePreset(preset.id, { version: preset.version, ...content }, this.adminMode())
      : this.service.createPreset(
          {
            kind: this.kind(),
            ...content,
            ...(this.adminMode() && form.userId ? { userId: form.userId } : {}),
          },
          this.adminMode(),
        );

    this.busy.set(true);
    this.error.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.open.set(false);
        this.saved.emit(saved);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(networkErrorMessage(error));
      },
    });
  }
}
