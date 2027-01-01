import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import {
  MAX_IPS_ALLOWLIST,
  newProtection,
  type IpsProtectionForm,
  type IpsSettingsForm,
} from '../network-preset-forms.utils';
import { ipsModeLabels, ipsProtectionLabel, untilUnblockedLabel } from '../network-presets.labels';
import { NETWORK_IPS_PROTECTION_KEYS, type NetworkIpsProtectionKey } from '../network-presets.types';

/** Mode, protections and allowlist: the same fields for one service and for a preset. Edits the form in place. */
@Component({
  selector: 'framework-network-ips-fields',
  standalone: true,
  imports: [
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './network-ips-fields.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class NetworkIpsFieldsComponent {
  readonly form = input.required<IpsSettingsForm>();
  readonly readOnly = input(false, { transform: booleanAttribute });
  /** Mode and protections come from a preset. */
  readonly allowlistOnly = input(false, { transform: booleanAttribute });
  /** Protections whose software is not on the server (marked in the list, they can be prepared). */
  readonly unavailable = input<readonly string[]>([]);

  readonly keys = NETWORK_IPS_PROTECTION_KEYS;
  readonly maxAllowlist = MAX_IPS_ALLOWLIST;
  readonly modes = ipsModeLabels();
  readonly untilUnblocked = untilUnblockedLabel();
  readonly t = {
    mode: $localize`:@@featureNetworkManager-colMode:Mode`,
    detectHint: $localize`:@@featureNetworkManager-ipsDetectHint:Attacks are counted and shown, nothing is blocked automatically. Addresses you block yourself stay blocked.`,
    blockHint: $localize`:@@featureNetworkManager-ipsBlockHint:Addresses with too many failures cannot reach the server until their time is over.`,
    protections: $localize`:@@featureNetworkManager-ipsProtections:Protections`,
    protectionsHint: $localize`:@@featureNetworkManager-ipsProtectionsHint:A protection without its software on the server has no effect.`,
    protection: $localize`:@@featureNetworkManager-ipsProtection:Protection`,
    addProtection: $localize`:@@featureNetworkManager-ipsAddProtection:Add protection`,
    noProtections: $localize`:@@featureNetworkManager-ipsNoProtections:No protections.`,
    maxRetries: $localize`:@@featureNetworkManager-ipsMaxRetries:Failures`,
    findMinutes: $localize`:@@featureNetworkManager-ipsFindMinutes:Within (min)`,
    banMinutes: $localize`:@@featureNetworkManager-ipsBanMinutes:Blocked for (min)`,
    allowlist: $localize`:@@featureNetworkManager-ipsAllowlist:Allowed addresses`,
    allowlistHint: $localize`:@@featureNetworkManager-ipsAllowlistHint:Addresses and networks that are never blocked. The addresses Decabill needs are always included.`,
    addAllowed: $localize`:@@featureNetworkManager-addAddress:Add address`,
    noAllowed: $localize`:@@featureNetworkManager-ipsNoAllowed:No own entries.`,
  };

  readonly newAllowed = () => ({ value: '' });
  readonly allowedLabel = (row: { value: string }, index: number) => row.value || `#${index + 1}`;
  readonly protectionLabel = (row: IpsProtectionForm) => ipsProtectionLabel(row.key);
  readonly nextProtection = (): IpsProtectionForm =>
    newProtection(this.keys.find((key) => !this.isUsed(key)) ?? this.keys[0]);

  /** The row's own protection and the ones no other row uses. */
  choices(row: IpsProtectionForm): NetworkIpsProtectionKey[] {
    return this.keys.filter((key) => key === row.key || !this.isUsed(key));
  }

  /** Another protection starts with its own usual values. */
  changeKey(row: IpsProtectionForm, key: NetworkIpsProtectionKey): void {
    Object.assign(row, newProtection(key));
  }

  optionLabel(key: string): string {
    const label = ipsProtectionLabel(key);

    return this.unavailable().includes(key)
      ? $localize`:@@featureNetworkManager-ipsNotInstalled:${label}:protection:, not installed`
      : label;
  }

  private isUsed(key: string): boolean {
    return this.form().protections.some((row) => row.key === key);
  }
}
