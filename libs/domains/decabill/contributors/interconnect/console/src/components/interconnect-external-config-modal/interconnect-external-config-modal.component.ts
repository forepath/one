import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { IDLE_LOOKUP } from '../../constants/interconnect-lookups.constants';
import { interconnectWarningText } from '../../labels/interconnect-warnings.labels';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import type { InterconnectExternalConfig, InterconnectMember } from '../../types/interconnect.types';
import {
  buildWireguardConfig,
  downloadWireguardConfig,
  wireguardConfigFileName,
  wireguardConfigQr,
} from '../../utils/wireguard-config.utils';
import { validateWireguardKey } from '../../utils/wireguard-keys.utils';

/**
 * Current configuration of an external device: a template without keys from the API. The user may paste the
 * device's private key (and the pre-shared key) to rebuild the complete file here; the keys stay in this browser.
 */
@Component({
  selector: 'decabill-interconnect-external-config-modal',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './interconnect-external-config-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectExternalConfigModalComponent {
  private readonly lookups = inject(InterconnectLookupsFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly member = input<InterconnectMember | null>(null);
  readonly adminMode = input(false);

  readonly warningText = interconnectWarningText;

  readonly t = {
    title: $localize`:@@interconnect-configTitle:Device configuration`,
    hint: $localize`:@@interconnect-configRebuildHint:Decabill does not know the private key of the device. Paste it to complete the file: it stays in this browser and is not sent.`,
    keys: $localize`:@@interconnect-keysCard:Keys`,
    privateKey: $localize`:@@interconnect-privateKey:Private key of the device`,
    presharedKey: $localize`:@@interconnect-presharedKey:Pre-shared key`,
    presharedKeyHint: $localize`:@@interconnect-presharedKeyHint:Only needed for links with a pre-shared key (shown when it was set or rotated).`,
    invalidKey: $localize`:@@interconnect-invalidKey:Not a WireGuard key.`,
    download: $localize`:@@interconnect-downloadConfig:Download configuration`,
    copy: $localize`:@@interconnect-copyConfig:Copy configuration`,
    copied: $localize`:@@interconnect-copied:Copied to the clipboard.`,
    showQr: $localize`:@@interconnect-showQr:Show QR code`,
    qrAlt: $localize`:@@interconnect-qrAlt:QR code of the WireGuard configuration`,
  };

  private readonly lookup = toSignal(this.lookups.deviceConfig$, { initialValue: IDLE_LOOKUP });
  readonly loading = computed(() => this.lookup().loading);
  readonly error = computed(() => this.lookup().error);
  readonly config = computed<InterconnectExternalConfig | null>(() => this.lookup().data);
  readonly privateKey = signal('');
  readonly presharedKey = signal('');
  readonly qrDataUrl = signal<string | null>(null);

  readonly needsPsk = computed(() => !!this.config()?.peers.some((peer) => peer.pskEnabled));
  readonly privateKeyInvalid = computed(() => !!this.privateKey().trim() && !validateWireguardKey(this.privateKey()));
  readonly presharedKeyInvalid = computed(
    () => !!this.presharedKey().trim() && !validateWireguardKey(this.presharedKey()),
  );
  readonly text = computed(() => {
    const config = this.config();

    return config ? buildWireguardConfig(config, this.privateKey().trim(), this.presharedKey().trim()) : '';
  });

  constructor() {
    effect(() => {
      const open = this.open();
      const member = this.member();

      untracked(() => (open && member ? this.load(member) : this.forget()));
    });
    this.destroyRef.onDestroy(() => this.forget());
  }

  async showQr(): Promise<void> {
    try {
      this.qrDataUrl.set(await wireguardConfigQr(this.text()));
    } catch {
      this.qrDataUrl.set(null);
    }
  }

  onKeyChange(): void {
    // A QR code of an older text would not match the file any more.
    this.qrDataUrl.set(null);
  }

  download(): void {
    downloadWireguardConfig(this.text(), wireguardConfigFileName(this.member()?.name ?? ''));
  }

  copy(): void {
    fpcCopyText(this.text());
    this.notify.success(this.t.copied);
  }

  private load(member: InterconnectMember): void {
    this.forget();
    this.lookups.load({
      kind: 'deviceConfig',
      networkId: member.networkId,
      memberId: member.id,
      adminMode: this.adminMode(),
    });
  }

  /** Drops the pasted keys and the rendered file (modal closed). */
  private forget(): void {
    this.lookups.clear('deviceConfig');
    this.privateKey.set('');
    this.presharedKey.set('');
    this.qrDataUrl.set(null);
  }
}
