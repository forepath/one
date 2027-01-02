import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import { MAX_IPS_ALLOWLIST, NETWORK_IPS_PROTECTION_KEYS } from '../../constants/network-presets.constants';
import { ipsModeLabels, ipsProtectionLabel, untilUnblockedLabel } from '../../labels/network-ips.labels';
import type { IpsProtectionForm, IpsSettingsForm } from '../../types/network-preset-forms.types';
import type { NetworkIpsProtectionKey } from '../../types/network-presets.types';
import { newProtection } from '../../utils/network-ips-form.utils';

/** Mode, protections and allowlist: the same fields for one service and for a preset. Edits the form in place. */
@Component({
  selector: 'decabill-network-ips-fields',
  imports: [
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './network-ips-fields.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkIpsFieldsComponent {
  readonly form = input.required<IpsSettingsForm>();
  readonly readOnly = input(false, { transform: booleanAttribute });
  /** Mode and protections come from a preset. */
  readonly allowlistOnly = input(false, { transform: booleanAttribute });
  /** Protections whose software is not on the server (marked in the list, they can be prepared). */
  readonly unavailable = input<readonly string[]>([]);

  protected readonly keys = NETWORK_IPS_PROTECTION_KEYS;
  protected readonly maxAllowlist = MAX_IPS_ALLOWLIST;
  protected readonly modes = ipsModeLabels();
  protected readonly untilUnblocked = untilUnblockedLabel();
  protected readonly t = {
    mode: $localize`:@@network-manager-colMode:Mode`,
    detectHint: $localize`:@@network-manager-ipsDetectHint:Attacks are counted and shown, nothing is blocked automatically. Addresses you block yourself stay blocked.`,
    blockHint: $localize`:@@network-manager-ipsBlockHint:Addresses with too many failures cannot reach the server until their time is over.`,
    protections: $localize`:@@network-manager-ipsProtections:Protections`,
    protectionsHint: $localize`:@@network-manager-ipsProtectionsHint:A protection without its software on the server has no effect.`,
    protection: $localize`:@@network-manager-ipsProtection:Protection`,
    addProtection: $localize`:@@network-manager-ipsAddProtection:Add protection`,
    noProtections: $localize`:@@network-manager-ipsNoProtections:No protections.`,
    maxRetries: $localize`:@@network-manager-ipsMaxRetries:Failures`,
    findMinutes: $localize`:@@network-manager-ipsFindMinutes:Within (min)`,
    banMinutes: $localize`:@@network-manager-ipsBanMinutes:Blocked for (min)`,
    allowlist: $localize`:@@network-manager-ipsAllowlist:Allowed addresses`,
    allowlistHint: $localize`:@@network-manager-ipsAllowlistHint:Addresses and networks that are never blocked. The addresses Decabill needs are always included.`,
    addAllowed: $localize`:@@network-manager-addAddress:Add address`,
    noAllowed: $localize`:@@network-manager-ipsNoAllowed:No own entries.`,
  };

  protected readonly newAllowed = (): { value: string } => ({ value: '' });
  protected readonly allowedLabel = (row: { value: string }, index: number): string => row.value || `#${index + 1}`;
  protected readonly protectionLabel = (row: IpsProtectionForm): string => ipsProtectionLabel(row.key);
  protected readonly nextProtection = (): IpsProtectionForm =>
    newProtection(this.keys.find((key) => !this.isUsed(key)) ?? this.keys[0]);

  /** The row's own protection and the ones no other row uses. */
  protected choices(row: IpsProtectionForm): NetworkIpsProtectionKey[] {
    return this.keys.filter((key) => key === row.key || !this.isUsed(key));
  }

  /** Another protection starts with its own usual values. */
  protected changeKey(row: IpsProtectionForm, key: NetworkIpsProtectionKey): void {
    Object.assign(row, newProtection(key));
  }

  protected optionLabel(key: string): string {
    const label = ipsProtectionLabel(key);

    return this.unavailable().includes(key)
      ? $localize`:@@network-manager-ipsNotInstalled:${label}:protection:, not installed`
      : label;
  }

  private isUsed(key: string): boolean {
    return this.form().protections.some((row) => row.key === key);
  }
}
