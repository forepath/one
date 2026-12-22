import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { INTERCONNECT_MAX_ENDPOINT_HOST_LENGTH, INTERCONNECT_MAX_NAME_LENGTH } from '../interconnect.constants';
import type { InterconnectExternalConfig, InterconnectExternalMemberResult } from '../interconnect.types';
import { InterconnectWarningPipe } from '../interconnect.warnings';
import { InterconnectFacade } from '../state/interconnect.facade';
import {
  buildWireguardConfig,
  downloadWireguardConfig,
  generateKeyPair,
  generatePresharedKey,
  isX25519Supported,
  validateWireguardKey,
  wireguardConfigFileName,
  wireguardConfigQr,
  WireguardKeysUnsupportedError,
} from '../utils/wireguard-keys';

export type ExternalKeyMode = 'generate' | 'paste';

/** Host names of the device endpoint (optional; most devices dial out and need none). */
const ENDPOINT_HOST_PATTERN = /^[A-Za-z0-9.:-]+$/;

/**
 * Adds an external device (laptop, phone, office router) to a network. The key pair is made in this browser (or the
 * user pastes the device's public key); only the public key is sent. After saving, the complete WireGuard
 * configuration (with the private key) is offered once as a download and a QR code: Decabill never stores it.
 */
@Component({
  selector: 'framework-interconnect-external-member-modal',
  standalone: true,
  imports: [
    CommonModule,
    InterconnectWarningPipe,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './interconnect-external-member-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectExternalMemberModalComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly networkId = input.required<string>();

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly maxNameLength = INTERCONNECT_MAX_NAME_LENGTH;
  readonly maxHostLength = INTERCONNECT_MAX_ENDPOINT_HOST_LENGTH;

  readonly t = {
    title: $localize`:@@featureInterconnect-addExternal:Add external device`,
    device: $localize`:@@featureInterconnect-deviceCard:Device`,
    keys: $localize`:@@featureInterconnect-keysCard:Keys`,
    name: $localize`:@@featureInterconnect-colName:Name`,
    keyMode: $localize`:@@featureInterconnect-keyMode:Key pair`,
    generate: $localize`:@@featureInterconnect-keyModeGenerate:Generate keys in this browser`,
    paste: $localize`:@@featureInterconnect-keyModePaste:Paste the public key of the device`,
    publicKey: $localize`:@@featureInterconnect-publicKey:Public key`,
    publicKeyHint: $localize`:@@featureInterconnect-publicKeyHint:The output of "wg pubkey" on the device (44 characters).`,
    invalidKey: $localize`:@@featureInterconnect-invalidKey:Not a WireGuard key.`,
    endpointHost: $localize`:@@featureInterconnect-endpointHost:Reachable at (optional)`,
    endpointHostHint: $localize`:@@featureInterconnect-endpointHostHint:Only for devices the servers can reach (e.g. an office router with a public address). Most devices dial out and need none.`,
    listenPort: $localize`:@@featureInterconnect-listenPort:Port`,
    psk: $localize`:@@featureInterconnect-pskSwitch:Use a pre-shared key (extra protection)`,
    pskHint: $localize`:@@featureInterconnect-pskHint:Generated in this browser and sent once to the servers; it is not stored by Decabill.`,
    unsupported: $localize`:@@featureInterconnect-x25519Unsupported:This browser cannot generate WireGuard keys. Generate them on the device ("wg genkey | tee private.key | wg pubkey") and paste the public key.`,
    privacy: $localize`:@@featureInterconnect-privateKeyPrivacy:The private key never leaves this browser: only the public key is sent.`,
    add: $localize`:@@featureInterconnect-add:Add`,
    resultTitle: $localize`:@@featureInterconnect-configTitle:Device configuration`,
    resultWarning: $localize`:@@featureInterconnect-configOnceWarning:Save the configuration now: the private key is not stored anywhere and cannot be shown again.`,
    resultTemplate: $localize`:@@featureInterconnect-configTemplateHint:Insert the private key of the device into the configuration (line PrivateKey).`,
    download: $localize`:@@featureInterconnect-downloadConfig:Download configuration`,
    copy: $localize`:@@featureInterconnect-copyConfig:Copy configuration`,
    copied: $localize`:@@featureInterconnect-copied:Copied to the clipboard.`,
    qrAlt: $localize`:@@featureInterconnect-qrAlt:QR code of the WireGuard configuration`,
    qrHint: $localize`:@@featureInterconnect-qrHint:Scan it with the WireGuard app on a phone or tablet.`,
    done: $localize`:@@featureInterconnect-done:Done`,
    invalidHost: $localize`:@@featureInterconnect-invalidHost:A host name or an address.`,
  };

  readonly step = signal<'form' | 'result'>('form');
  readonly supported = signal(true);
  readonly working = signal(false);
  readonly formError = signal<string | null>(null);
  readonly configText = signal('');
  readonly qrDataUrl = signal<string | null>(null);
  readonly config = signal<InterconnectExternalConfig | null>(null);
  readonly withPrivateKey = signal(false);

  name = '';
  keyMode: ExternalKeyMode = 'generate';
  pastedKey = '';
  endpointHost = '';
  listenPort = '';
  usePsk = false;

  /** Kept only between sending the public key and showing the configuration; never sent, never stored. */
  private privateKey: string | null = null;
  private presharedKey: string | null = null;
  private submitted = false;

  constructor() {
    effect(() => {
      const open = this.open();

      untracked(() => (open ? this.reset() : this.forgetSecrets()));
    });
    this.facade.lastResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((last) => {
      if (!this.submitted || last?.mutation.type !== 'addExternalMember') return;

      this.submitted = false;
      this.facade.dismissFeedback();
      void this.showResult((last.result as InterconnectExternalMemberResult).config);
    });
    this.facade.actionError$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((error) => {
      if (error && this.submitted) {
        this.submitted = false;
        this.privateKey = null;
        this.presharedKey = null;
        this.working.set(false);
      }
    });
    this.destroyRef.onDestroy(() => this.forgetSecrets());
  }

  private reset(): void {
    this.step.set('form');
    this.name = '';
    this.keyMode = 'generate';
    this.pastedKey = '';
    this.endpointHost = '';
    this.listenPort = '';
    this.usePsk = false;
    this.formError.set(null);
    this.working.set(false);
    this.forgetSecrets();
    void isX25519Supported().then((supported) => {
      this.supported.set(supported);

      if (!supported) this.keyMode = 'paste';
    });
  }

  private forgetSecrets(): void {
    this.privateKey = null;
    this.presharedKey = null;
    this.submitted = false;
    this.configText.set('');
    this.qrDataUrl.set(null);
    this.config.set(null);
  }

  hostValid(): boolean {
    const host = this.endpointHost.trim();

    return !host || (host.length <= INTERCONNECT_MAX_ENDPOINT_HOST_LENGTH && ENDPOINT_HOST_PATTERN.test(host));
  }

  portValid(): boolean {
    const port = this.listenPort.trim();

    return !port || (/^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535);
  }

  pastedKeyValid(): boolean {
    return validateWireguardKey(this.pastedKey);
  }

  valid(): boolean {
    return (
      !!this.name.trim() &&
      this.name.trim().length <= INTERCONNECT_MAX_NAME_LENGTH &&
      (this.keyMode === 'generate' ? this.supported() : this.pastedKeyValid()) &&
      this.hostValid() &&
      this.portValid()
    );
  }

  async submit(): Promise<void> {
    if (!this.valid() || this.working()) return;

    this.formError.set(null);
    this.working.set(true);

    let publicKey = this.pastedKey.trim();

    if (this.keyMode === 'generate') {
      try {
        const pair = await generateKeyPair();

        publicKey = pair.publicKey;
        this.privateKey = pair.privateKey;
      } catch (error) {
        this.working.set(false);
        this.supported.set(!(error instanceof WireguardKeysUnsupportedError));
        this.keyMode = 'paste';
        this.formError.set(this.t.unsupported);

        return;
      }
    } else {
      this.privateKey = null;
    }

    this.presharedKey = this.usePsk ? generatePresharedKey() : null;
    this.submitted = true;
    this.facade.mutate({
      type: 'addExternalMember',
      networkId: this.networkId(),
      input: {
        name: this.name.trim(),
        publicKey,
        role: 'member',
        ...(this.endpointHost.trim() ? { endpointHost: this.endpointHost.trim() } : {}),
        ...(this.listenPort.trim() ? { listenPort: Number(this.listenPort.trim()) } : {}),
        pskEnabled: this.usePsk,
        ...(this.presharedKey ? { presharedKey: this.presharedKey } : {}),
      },
    });
  }

  private async showResult(config: InterconnectExternalConfig): Promise<void> {
    const text = buildWireguardConfig(config, this.privateKey, this.presharedKey);

    this.withPrivateKey.set(!!this.privateKey);
    // The configuration text now holds the keys; the separate copies are no longer needed.
    this.privateKey = null;
    this.presharedKey = null;
    this.config.set(config);
    this.configText.set(text);
    this.step.set('result');
    this.working.set(false);

    try {
      this.qrDataUrl.set(await wireguardConfigQr(text));
    } catch {
      this.qrDataUrl.set(null);
    }
  }

  download(): void {
    downloadWireguardConfig(this.configText(), wireguardConfigFileName(this.name));
  }

  copy(): void {
    fpcCopyText(this.configText());
    this.notify.success(this.t.copied);
  }

  close(): void {
    this.open.set(false);
  }
}
