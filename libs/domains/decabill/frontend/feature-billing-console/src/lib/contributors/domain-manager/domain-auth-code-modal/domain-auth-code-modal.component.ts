import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  IdentitySecondFactorPromptComponent,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  readSecondFactorChallenge,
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
  fpcCopyText,
} from '@forepath/shared/frontend/ui-components';

import { domainErrorMessage } from '../domain-manager.errors';
import type { RegisteredDomain } from '../domain-manager.types';
import { RegisteredDomainsService, type DomainStepUp } from '../registered-domains.service';

const STEP_UP_2FA_CODES = ['STEP_UP_2FA_REQUIRED', 'STEP_UP_2FA_INVALID'] as const;

/** Shows the transfer code of a domain after the account password (and second factor) was entered again. */
@Component({
  selector: 'framework-domain-auth-code-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IdentitySecondFactorPromptComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './domain-auth-code-modal.component.html',
})
export class DomainAuthCodeModalComponent {
  private readonly service = inject(RegisteredDomainsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly domain = input.required<RegisteredDomain>();

  readonly title = $localize`:@@featureDomains-authCodeTitle:Transfer code`;
  readonly password = signal('');
  readonly challenge = signal<SecondFactorChallenge | null>(null);
  readonly method = signal<Login2faMethod | null>(null);
  readonly code = signal('');
  readonly authCode = signal<string | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    // Nothing stays in memory once the dialog is closed.
    effect(() => {
      this.open();
      this.password.set('');
      this.challenge.set(null);
      this.method.set(null);
      this.code.set('');
      this.authCode.set(null);
      this.error.set(null);
    });
  }

  submit(): void {
    const method = this.method();
    const code = this.code().trim();

    if (this.challenge() && method && method !== 'webauthn') {
      if (!isSecondFactorCodeComplete(method, code)) return;

      this.request({ currentPassword: this.password(), method, code: normalizeSecondFactorCode(method, code) });
    } else {
      this.request({ currentPassword: this.password() });
    }
  }

  onAssertion(webauthn: WebAuthnAssertion): void {
    this.request({ currentPassword: this.password(), method: 'webauthn', webauthn });
  }

  copy(): void {
    const code = this.authCode();

    if (code) fpcCopyText(code);
  }

  private request(proof: DomainStepUp): void {
    if (this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    // Second-factor codes are single use.
    this.code.set('');
    this.service
      .authCode(this.domain().id, proof.currentPassword ? proof : { ...proof, currentPassword: undefined })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ authCode }) => {
          this.busy.set(false);
          this.password.set('');
          this.challenge.set(null);
          this.authCode.set(authCode);
        },
        error: (error: unknown) => {
          const challenge = readSecondFactorChallenge(error, STEP_UP_2FA_CODES);
          const first = challenge && !this.challenge();

          this.busy.set(false);

          if (challenge) this.challenge.set(challenge);

          // The first answer only asks for the second factor.
          this.error.set(first ? null : domainErrorMessage(error));
        },
      });
  }
}
