import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
  untracked,
} from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { IpsSettingsForm } from '../../types/network-preset-forms.types';
import type { NetworkIpsSettingsInput, NetworkIpsState } from '../../types/network-presets.types';
import {
  allowlistValues,
  ipsForm,
  ipsSettings,
  isAllowlistValid,
  isIpsFormValid,
} from '../../utils/network-ips-form.utils';
import { NetworkIpsFieldsComponent } from '../network-ips-fields/network-ips-fields.component';

/** IDS / IPS settings of one service. With a preset only the service's own allowlist can be edited. */
@Component({
  selector: 'decabill-network-ips-settings-modal',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    NetworkIpsFieldsComponent,
  ],
  templateUrl: './network-ips-settings-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkIpsSettingsModalComponent {
  readonly open = model(false);
  readonly ips = input.required<NetworkIpsState>();
  readonly busy = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  readonly submitted = output<NetworkIpsSettingsInput>();

  protected readonly t = {
    title: $localize`:@@network-manager-ipsSettings:IDS / IPS settings`,
    settings: $localize`:@@network-manager-settings:Settings`,
    save: $localize`:@@network-manager-save:Save`,
  };
  /** Settings of the moment in which the dialog opens; the fields write into it. */
  protected readonly form = linkedSignal<boolean, IpsSettingsForm>({
    source: this.open,
    computation: (isOpen, previous) => {
      if (isOpen) return ipsForm(untracked(this.ips));

      return previous?.value ?? ipsForm(null);
    },
  });
  protected readonly unavailable = computed(() =>
    this.ips()
      .protections.filter((protection) => protection.available === false)
      .map((protection) => protection.key),
  );

  protected presetText(name: string): string {
    return $localize`:@@network-manager-ipsPresetNote:Mode and protections come from the preset ${name}:preset:. Switch single protections in the list of presets.`;
  }

  protected canSave(): boolean {
    return this.ips().preset ? isAllowlistValid(this.form()) : isIpsFormValid(this.form());
  }

  protected save(): void {
    if (!this.canSave()) return;

    this.submitted.emit(this.ips().preset ? { allowlist: allowlistValues(this.form()) } : ipsSettings(this.form()));
  }
}
