import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  WEBAUTHN_CLIENT,
  WebAuthnClientError,
  type Login2faMethod,
  type WebAuthnAssertion,
  type WebAuthnRequestOptions,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormFieldComponent,
  FpcOtpInputComponent,
} from '@forepath/shared/frontend/ui-components';

/** Message of a failed browser prompt. */
export function webAuthnPromptErrorMessage(error: unknown): string {
  const reason = error instanceof WebAuthnClientError ? error.reason : 'failed';

  switch (reason) {
    case 'cancelled':
      return $localize`:@@featureSecondFactor-webauthnCancelled:The security key prompt was cancelled or timed out. Please try again.`;
    case 'unsupported':
      return $localize`:@@featureSecondFactor-webauthnUnsupported:Security keys and passkeys are not available in this browser or app.`;
    default:
      return $localize`:@@featureSecondFactor-webauthnFailed:The security key could not be used. Please try again.`;
  }
}

/**
 * Second-factor input of login, step-ups and the app grant page: a code field (authenticator app / email code) or a
 * security key prompt (WebAuthn: security keys, Windows Hello, Touch ID, passkeys), with links to switch between the
 * offered methods. WebAuthn is hidden where it cannot work (the desktop apps serve the console from `127.0.0.1`).
 *
 * The code is two-way bound (`code`); a successful security key prompt emits `assertion`.
 */
@Component({
  selector: 'identity-auth-second-factor-prompt',
  imports: [FormsModule, FpcAlertComponent, FpcButtonComponent, FpcFormFieldComponent, FpcOtpInputComponent],
  templateUrl: './second-factor-prompt.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class IdentitySecondFactorPromptComponent {
  /** Offered methods, preferred first. */
  readonly methods = input<Login2faMethod[]>([]);
  /** Request options of the current challenge (null until the server issued one). */
  readonly webauthnOptions = input<WebAuthnRequestOptions | null>(null);
  readonly disabled = input(false);
  /** Prefix of the element ids (several prompts can be on one page). */
  readonly idPrefix = input('secondFactor');
  /** Open the browser prompt as soon as request options arrive (once per challenge). */
  readonly autoStart = input(false);
  /** Selected method (follows the first usable offered method unless the user switches). */
  readonly method = model<Login2faMethod | null>(null);
  readonly code = model('');
  readonly assertion = output<WebAuthnAssertion>();

  private readonly webauthnClient = inject(WEBAUTHN_CLIENT);

  readonly webauthnUsable = this.webauthnClient.isUsable();
  readonly usableMethods = computed(() =>
    this.methods().filter((method) => method !== 'webauthn' || this.webauthnUsable),
  );
  readonly activeMethod = computed<Login2faMethod | null>(() => {
    const selected = this.method();
    const usable = this.usableMethods();

    return selected && usable.includes(selected) ? selected : (usable[0] ?? null);
  });
  /** The account offers WebAuthn but it cannot be used here (desktop app, unsupported browser). */
  readonly webauthnUnavailableHere = computed(() => this.methods().includes('webauthn') && !this.webauthnUsable);
  readonly otherMethods = computed(() => this.usableMethods().filter((method) => method !== this.activeMethod()));
  readonly prompting = signal(false);
  readonly promptError = signal<string | null>(null);

  readonly unavailableOnlyMessage = $localize`:@@featureSecondFactor-webauthnOnlyUnavailable:Your account uses a security key or passkey, which cannot be used in this app. Please sign in with the web console in your browser, or ask an administrator for help.`;
  readonly unavailableHintMessage = $localize`:@@featureSecondFactor-webauthnUnavailableHint:Security keys and passkeys cannot be used in this app. Use another method below.`;
  readonly codeLabel = $localize`:@@featureSecondFactor-codeLabel:Verification code`;
  readonly backupCodeLabel = $localize`:@@featureSecondFactor-backupCodeLabel:Backup code`;
  /** `XXXXX-XXXXX` */
  readonly backupCodeGroups: readonly number[] = [5, 5];

  private lastAutoStarted: WebAuthnRequestOptions | null = null;

  constructor() {
    effect(() => {
      const active = this.activeMethod();

      if (active !== untracked(() => this.method())) {
        untracked(() => this.method.set(active));
      }
    });
    effect(() => {
      const options = this.webauthnOptions();

      if (
        this.autoStart() &&
        options &&
        options !== this.lastAutoStarted &&
        this.activeMethod() === 'webauthn' &&
        !untracked(() => this.disabled())
      ) {
        this.lastAutoStarted = options;
        untracked(() => void this.useSecurityKey());
      }
    });
  }

  methodSwitchLabel(method: Login2faMethod): string {
    switch (method) {
      case 'webauthn':
        return $localize`:@@featureSecondFactor-useWebauthn:Use a security key or passkey instead`;
      case 'totp':
        return $localize`:@@featureSecondFactor-useTotp:Use your authenticator app instead`;
      case 'backup_code':
        return $localize`:@@featureSecondFactor-useBackupCode:Use a backup code instead`;
      default:
        return $localize`:@@featureSecondFactor-useEmail:Use an email code instead`;
    }
  }

  switchTo(method: Login2faMethod): void {
    this.method.set(method);
    this.code.set('');
    this.promptError.set(null);
  }

  async useSecurityKey(): Promise<void> {
    const options = this.webauthnOptions();

    if (!options || this.prompting()) {
      return;
    }

    this.prompting.set(true);
    this.promptError.set(null);

    try {
      this.assertion.emit(await this.webauthnClient.requestAssertion(options));
    } catch (error) {
      this.promptError.set(webAuthnPromptErrorMessage(error));
    } finally {
      this.prompting.set(false);
    }
  }
}
