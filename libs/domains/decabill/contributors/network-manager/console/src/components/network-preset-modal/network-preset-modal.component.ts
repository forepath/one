import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { PresetForm } from '../../types/network-preset-forms.types';
import type { NetworkPreset, NetworkPresetKind } from '../../types/network-presets.types';
import type { NetworkPresetChange } from '../../types/network-state.types';
import { ipsSettings, isIpsFormValid } from '../../utils/network-ips-form.utils';
import { presetServiceCount } from '../../utils/network-preset-counts.utils';
import { isPresetRuleValid, presetForm, presetRuleInput } from '../../utils/network-preset-forms.utils';
import { NetworkIpsFieldsComponent } from '../network-ips-fields/network-ips-fields.component';
import { NetworkPresetRulesComponent } from '../network-preset-rules/network-preset-rules.component';

/** Creates or edits a preset; provided presets open read-only for customers. */
@Component({
  selector: 'decabill-network-preset-modal',
  imports: [
    CustomerSelectDirective,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    NetworkIpsFieldsComponent,
    NetworkPresetRulesComponent,
  ],
  templateUrl: './network-preset-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPresetModalComponent {
  readonly open = model(false);
  readonly kind = input.required<NetworkPresetKind>();
  /** Null: a new preset. */
  readonly preset = input<NetworkPreset | null>(null);
  readonly adminMode = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  readonly submitted = output<NetworkPresetChange>();

  protected readonly t = {
    create: $localize`:@@network-manager-createPreset:Create preset`,
    edit: $localize`:@@network-manager-editPreset:Edit preset`,
    general: $localize`:@@network-manager-general:General`,
    name: $localize`:@@network-manager-colName:Name`,
    description: $localize`:@@network-manager-description:Description`,
    customer: $localize`:@@network-manager-customer:Customer`,
    customerHint: $localize`:@@network-manager-presetCustomerHint:Leave empty to provide the preset to every customer. Customers can use it, but not change it.`,
    readOnly: $localize`:@@network-manager-presetReadOnly:This preset is provided for you. You can use it, but not change it.`,
    settings: $localize`:@@network-manager-settings:Settings`,
    rules: $localize`:@@network-manager-rulesTitle:Rules`,
    rolloutHint: $localize`:@@network-manager-presetRolloutHint:Changes are applied to the services with this preset one after another. Services with switched rules wait for a confirmation.`,
    save: $localize`:@@network-manager-save:Save`,
  };
  /** Filled anew each time the dialog opens; the fields write into it. */
  protected readonly form = linkedSignal<{ isOpen: boolean; preset: NetworkPreset | null }, PresetForm>({
    source: () => ({ isOpen: this.open(), preset: this.preset() }),
    computation: ({ isOpen, preset }, previous) => (isOpen || !previous ? presetForm(preset) : previous.value),
  });
  protected readonly readOnly = computed(() => this.preset()?.readOnly ?? false);
  protected readonly title = computed(() => {
    const preset = this.preset();

    if (!preset) return this.t.create;

    return preset.readOnly ? preset.name : this.t.edit;
  });
  protected readonly serviceCount = computed(() => {
    const preset = this.preset();

    return preset ? presetServiceCount(preset) : 0;
  });

  protected canSave(): boolean {
    const form = this.form();

    return (
      !!form.name.trim() && (this.kind() === 'ips' ? isIpsFormValid(form.ips) : form.rules.every(isPresetRuleValid))
    );
  }

  protected save(): void {
    if (!this.canSave() || this.readOnly()) return;

    const preset = this.preset();
    const form = this.form();
    const kind = this.kind();
    const content = {
      name: form.name.trim(),
      description: form.description.trim(),
      ...(kind === 'ips' ? { ips: ipsSettings(form.ips) } : { rules: form.rules.map(presetRuleInput) }),
    };

    this.submitted.emit(
      preset
        ? { type: 'update', presetId: preset.id, input: { version: preset.version, ...content } }
        : {
            type: 'create',
            input: { kind, ...content, ...(this.adminMode() && form.userId ? { userId: form.userId } : {}) },
          },
    );
  }
}
