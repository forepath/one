import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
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
import type { Subscription } from 'rxjs';

import { normalizeInterconnectError } from '../interconnect.errors';
import { InterconnectService } from '../interconnect.service';
import type { InterconnectExternalConfig, InterconnectMember } from '../interconnect.types';
import { InterconnectWarningPipe } from '../interconnect.warnings';
import {
  buildWireguardConfig,
  downloadWireguardConfig,
  validateWireguardKey,
  wireguardConfigFileName,
  wireguardConfigQr,
} from '../utils/wireguard-keys';

/**
 * Current configuration of an external device: a template without keys from the API. The user may paste the
 * device's private key (and the pre-shared key) to rebuild the complete file here; the keys stay in this browser.
 */
@Component({
  selector: 'framework-interconnect-external-config-modal',
  standalone: true,
  imports: [
    CommonModule,
    InterconnectWarningPipe,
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
  private readonly api = inject(InterconnectService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly member = input<InterconnectMember | null>(null);
  readonly adminMode = input(false);

  readonly t = {
    title: $localize`:@@featureInterconnect-configTitle:Device configuration`,
    hint: $localize`:@@featureInterconnect-configRebuildHint:Decabill does not know the private key of the device. Paste it to complete the file: it stays in this browser and is not sent.`,
    keys: $localize`:@@featureInterconnect-keysCard:Keys`,
    privateKey: $localize`:@@featureInterconnect-privateKey:Private key of the device`,
    presharedKey: $localize`:@@featureInterconnect-presharedKey:Pre-shared key`,
    presharedKeyHint: $localize`:@@featureInterconnect-presharedKeyHint:Only needed for links with a pre-shared key (shown when it was set or rotated).`,
    invalidKey: $localize`:@@featureInterconnect-invalidKey:Not a WireGuard key.`,
    download: $localize`:@@featureInterconnect-downloadConfig:Download configuration`,
    copy: $localize`:@@featureInterconnect-copyConfig:Copy configuration`,
    copied: $localize`:@@featureInterconnect-copied:Copied to the clipboard.`,
    showQr: $localize`:@@featureInterconnect-showQr:Show QR code`,
    qrAlt: $localize`:@@featureInterconnect-qrAlt:QR code of the WireGuard configuration`,
  };

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly config = signal<InterconnectExternalConfig | null>(null);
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

  private request: Subscription | null = null;

  constructor() {
    effect(() => {
      const open = this.open();
      const member = this.member();

      untracked(() => (open && member ? this.load(member) : this.forget()));
    });
    this.destroyRef.onDestroy(() => this.forget());
  }

  private load(member: InterconnectMember): void {
    this.forget();
    this.loading.set(true);
    this.request = this.api
      .getExternalConfig(member.networkId, member.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config) => {
          this.config.set(config);
          this.loading.set(false);
        },
        error: (error) => {
          this.error.set(normalizeInterconnectError(error));
          this.loading.set(false);
        },
      });
  }

  /** Drops the pasted keys and the rendered file (modal closed). */
  private forget(): void {
    this.request?.unsubscribe();
    this.request = null;
    this.config.set(null);
    this.error.set(null);
    this.privateKey.set('');
    this.presharedKey.set('');
    this.qrDataUrl.set(null);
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
}
