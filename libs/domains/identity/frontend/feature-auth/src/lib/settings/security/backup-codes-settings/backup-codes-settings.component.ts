import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AuthenticationFacade,
  AuthService,
  IDENTITY_AUTH_ENVIRONMENT,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  readSecondFactorChallenge,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
  type IdentityAuthEnvironment,
  type Login2faMethod,
  type SecondFactorChallenge,
  type SecondFactorProof,
  type TwoFactorStatus,
  type WebAuthnAssertion,
} from '@forepath/identity/frontend';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import { IdentityBackupCodesListComponent } from '../../../backup-codes/backup-codes-list/backup-codes-list.component';
import { IdentitySecondFactorPromptComponent } from '../../../second-factor-prompt/second-factor-prompt.component';

/** Remaining codes at or below which the section warns. */
export const BACKUP_CODES_LOW_THRESHOLD = 2;

/**
 * Backup codes in the security settings: remaining count, create / rotate after identity confirmation (password and a
 * current second factor), then the new codes once with copy and download. The codes stay in this component's state.
 */
@Component({
  selector: 'identity-auth-backup-codes-settings',
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    IdentityBackupCodesListComponent,
    IdentitySecondFactorPromptComponent,
  ],
  templateUrl: './backup-codes-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class IdentityBackupCodesSettingsComponent {
  private readonly authService = inject(AuthService);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly destroyRef = inject(DestroyRef);
  readonly productName = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT).productName;

  readonly status = input.required<TwoFactorStatus>();

  readonly formOpen = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly currentPassword = signal('');
  readonly challenge = signal<SecondFactorChallenge | null>(null);
  readonly method = signal<Login2faMethod | null>(null);
  readonly code = signal('');
  /** Codes of the last generation (shown once). */
  readonly codes = signal<string[] | null>(null);

  readonly lowThreshold = BACKUP_CODES_LOW_THRESHOLD;

  remaining(): number {
    return this.status().backupCodesRemaining ?? 0;
  }

  hasCodes(): boolean {
    return !!this.status().backupCodesGeneratedAt;
  }

  canSubmit(): boolean {
    if (this.busy() || this.currentPassword().length === 0) {
      return false;
    }

    const method = this.method();

    return !this.challenge() || method === 'webauthn' || isSecondFactorCodeComplete(method, this.code());
  }

  onOpen(): void {
    this.reset();
    this.formOpen.set(true);
  }

  onCancel(): void {
    this.reset();
  }

  onDone(): void {
    this.codes.set(null);
  }

  onSubmit(proof?: SecondFactorProof): void {
    if (!proof && !this.canSubmit()) {
      return;
    }

    const method = this.method();
    const secondFactor: SecondFactorProof | undefined =
      proof ??
      (this.challenge() && method && method !== 'webauthn' && this.code().trim()
        ? { method, code: normalizeSecondFactorCode(method, this.code()) }
        : undefined);

    this.busy.set(true);
    this.error.set(null);
    this.code.set('');
    this.authService
      .generateBackupCodes(this.currentPassword(), secondFactor)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.reset();
          this.codes.set(result.codes);
          this.authFacade.loadTwoFactorStatus();
        },
        error: (error: unknown) => {
          this.busy.set(false);

          const challenge = readSecondFactorChallenge(error, [STEP_UP_2FA_REQUIRED_CODE, STEP_UP_2FA_INVALID_CODE]);

          if (challenge) {
            this.challenge.set(challenge);

            if (challenge.code === STEP_UP_2FA_INVALID_CODE) {
              this.error.set(this.messageOf(error));
            }

            return;
          }

          this.error.set(this.messageOf(error));
        },
      });
  }

  onAssertion(assertion: WebAuthnAssertion): void {
    this.onSubmit({ method: 'webauthn', webauthn: assertion });
  }

  private reset(): void {
    this.formOpen.set(false);
    this.busy.set(false);
    this.error.set(null);
    this.currentPassword.set('');
    this.challenge.set(null);
    this.method.set(null);
    this.code.set('');
  }

  private messageOf(error: unknown): string {
    const message = error instanceof HttpErrorResponse ? (error.error as { message?: unknown } | null)?.message : null;

    if (typeof message === 'string') {
      return message;
    }

    return $localize`:@@featureBackupCodes-failed:The backup codes could not be created. Please try again.`;
  }
}
