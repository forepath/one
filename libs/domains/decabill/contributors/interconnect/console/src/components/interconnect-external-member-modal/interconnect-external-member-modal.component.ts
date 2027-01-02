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
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import {
  ENDPOINT_HOST_PATTERN,
  INTERCONNECT_MAX_ENDPOINT_HOST_LENGTH,
  INTERCONNECT_MAX_NAME_LENGTH,
} from '../../constants/interconnect-limits.constants';
import { interconnectWarningText } from '../../labels/interconnect-warnings.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import type { ExternalKeyMode } from '../../types/interconnect-views.types';
import type { InterconnectExternalConfig, InterconnectExternalMemberResult } from '../../types/interconnect.types';
import {
  buildWireguardConfig,
  downloadWireguardConfig,
  wireguardConfigFileName,
  wireguardConfigQr,
} from '../../utils/wireguard-config.utils';
import { WireguardKeysUnsupportedError } from '../../utils/wireguard-keys-unsupported-error.utils';
import {
  generateKeyPair,
  generatePresharedKey,
  isX25519Supported,
  validateWireguardKey,
} from '../../utils/wireguard-keys.utils';

/**
 * Adds an external device (laptop, phone, office router) to a network. The key pair is made in this browser (or the
 * user pastes the device's public key); only the public key is sent. After saving, the complete WireGuard
 * configuration (with the private key) is offered once as a download and a QR code: Decabill never stores it.
 */
@Component({
  selector: 'decabill-interconnect-external-member-modal',
  imports: [
    CommonModule,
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
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly networkId = input.required<string>();

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly maxNameLength = INTERCONNECT_MAX_NAME_LENGTH;
  readonly maxHostLength = INTERCONNECT_MAX_ENDPOINT_HOST_LENGTH;

  readonly warningText = interconnectWarningText;

  readonly t = {
    title: $localize`:@@interconnect-addExternal:Add external device`,
    device: $localize`:@@interconnect-deviceCard:Device`,
    keys: $localize`:@@interconnect-keysCard:Keys`,
    name: $localize`:@@interconnect-colName:Name`,
    keyMode: $localize`:@@interconnect-keyMode:Key pair`,
    generate: $localize`:@@interconnect-keyModeGenerate:Generate keys in this browser`,
    paste: $localize`:@@interconnect-keyModePaste:Paste the public key of the device`,
    publicKey: $localize`:@@interconnect-publicKey:Public key`,
    publicKeyHint: $localize`:@@interconnect-publicKeyHint:The output of "wg pubkey" on the device (44 characters).`,
    invalidKey: $localize`:@@interconnect-invalidKey:Not a WireGuard key.`,
    endpointHost: $localize`:@@interconnect-endpointHost:Reachable at (optional)`,
    endpointHostHint: $localize`:@@interconnect-endpointHostHint:Only for devices the servers can reach (e.g. an office router with a public address). Most devices dial out and need none.`,
    listenPort: $localize`:@@interconnect-listenPort:Port`,
    psk: $localize`:@@interconnect-pskSwitch:Use a pre-shared key (extra protection)`,
    pskHint: $localize`:@@interconnect-pskHint:Generated in this browser and sent once to the servers; it is not stored by Decabill.`,
    unsupported: $localize`:@@interconnect-x25519Unsupported:This browser cannot generate WireGuard keys. Generate them on the device ("wg genkey | tee private.key | wg pubkey") and paste the public key.`,
    privacy: $localize`:@@interconnect-privateKeyPrivacy:The private key never leaves this browser: only the public key is sent.`,
    add: $localize`:@@interconnect-add:Add`,
    resultTitle: $localize`:@@interconnect-configTitle:Device configuration`,
    resultWarning: $localize`:@@interconnect-configOnceWarning:Save the configuration now: the private key is not stored anywhere and cannot be shown again.`,
    resultTemplate: $localize`:@@interconnect-configTemplateHint:Insert the private key of the device into the configuration (line PrivateKey).`,
    download: $localize`:@@interconnect-downloadConfig:Download configuration`,
    copy: $localize`:@@interconnect-copyConfig:Copy configuration`,
    copied: $localize`:@@interconnect-copied:Copied to the clipboard.`,
    qrAlt: $localize`:@@interconnect-qrAlt:QR code of the WireGuard configuration`,
    qrHint: $localize`:@@interconnect-qrHint:Scan it with the WireGuard app on a phone or tablet.`,
    done: $localize`:@@interconnect-done:Done`,
    invalidHost: $localize`:@@interconnect-invalidHost:A host name or an address.`,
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
}
