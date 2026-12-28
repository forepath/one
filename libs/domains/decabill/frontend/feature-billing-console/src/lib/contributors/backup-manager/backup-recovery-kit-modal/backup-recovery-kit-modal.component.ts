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
import {
  IDENTITY_AUTH_ENVIRONMENT,
  IdentitySecondFactorPromptComponent,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  readSecondFactorChallenge,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
  type Login2faMethod,
  type SecondFactorChallenge,
  type WebAuthnAssertion,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { backupErrorMessage } from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';

import { recoveryKitText } from './backup-recovery-kit.utils';

/** Downloads the recovery kit of a service after confirming the account. */
@Component({
  selector: 'framework-backup-recovery-kit-modal',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    IdentitySecondFactorPromptComponent,
  ],
  templateUrl: './backup-recovery-kit-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupRecoveryKitModalComponent {
  private readonly service = inject(BackupManagerService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  /** Accounts of OIDC / SAML sign-ins have no password to confirm. */
  readonly needsPassword = inject(IDENTITY_AUTH_ENVIRONMENT).authentication.type === 'users';

  readonly t = {
    title: $localize`:@@featureBackups-recoveryKit:Recovery kit`,
    intro: $localize`:@@featureBackups-recoveryKitIntro:The file contains the folders and encryption passwords of this service's backups. Together with the login data of the target it opens them without this console. Keep it in a safe place.`,
    confirm: $localize`:@@featureBackups-confirmAccount:Confirm it is you`,
    password: $localize`:@@featureBackups-currentPassword:Current password`,
    download: $localize`:@@featureBackups-download:Download`,
    cancel: $localize`:@@featureBackups-cancel:Cancel`,
    none: $localize`:@@featureBackups-kitEmpty:There are no backups yet. Download the kit after the first one.`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly password = signal('');
  readonly challenge = signal<SecondFactorChallenge | null>(null);
  readonly method = signal<Login2faMethod | null>(null);
  readonly code = signal('');
  readonly canSubmit = computed(() => {
    const method = this.method();

    return (
      !this.busy() &&
      (!this.needsPassword || !!this.password()) &&
      (!this.challenge() || (!!method && method !== 'webauthn' && isSecondFactorCodeComplete(method, this.code())))
    );
  });

  constructor() {
    effect(() => {
      this.open();
      untracked(() => this.reset());
    });
  }

  submit(webauthn?: WebAuthnAssertion): void {
    if (!webauthn && !this.canSubmit()) return;

    const method = this.method();
    const proof = webauthn
      ? { method: 'webauthn', webauthn }
      : this.challenge() && method
        ? { method, code: normalizeSecondFactorCode(method, this.code()) }
        : {};

    this.busy.set(true);
    this.error.set(null);
    this.code.set('');
    this.service
      .recoveryKit(this.subscriptionId(), this.itemId(), {
        ...(this.needsPassword ? { currentPassword: this.password() } : {}),
        ...proof,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (kit) => {
          this.busy.set(false);

          if (kit.sets.length === 0) {
            this.error.set(this.t.none);

            return;
          }

          saveText(
            recoveryKitText(kit),
            `backup-recovery-kit-${kit.serviceName.replace(/[^A-Za-z0-9._-]+/g, '-')}.txt`,
          );
          this.open.set(false);
        },
        error: (error: unknown) => {
          this.busy.set(false);

          const challenge = readSecondFactorChallenge(error, [STEP_UP_2FA_REQUIRED_CODE, STEP_UP_2FA_INVALID_CODE]);

          if (challenge) this.challenge.set(challenge);

          if (challenge?.code !== STEP_UP_2FA_REQUIRED_CODE) this.error.set(backupErrorMessage(error));
        },
      });
  }

  private reset(): void {
    this.error.set(null);
    this.password.set('');
    this.challenge.set(null);
    this.method.set(null);
    this.code.set('');
  }
}

function saveText(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');

  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
