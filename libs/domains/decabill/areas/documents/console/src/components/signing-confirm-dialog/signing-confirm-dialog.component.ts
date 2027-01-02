import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { DocumentSigningTarget } from '@decabill/documents-api';
import {
  IdentitySecondFactorPromptComponent,
  isSecondFactorCodeComplete,
  type Login2faMethod,
  normalizeSecondFactorCode,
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
  FpcOtpInputComponent,
} from '@forepath/shared/frontend/ui-components';

import { DocumentSigningFacade } from '../../state/document-signing/document-signing.facade';

/** Signers confirm who they are: accounts with password and second factor, everybody else with an emailed code. */
@Component({
  selector: 'framework-signing-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcOtpInputComponent,
    IdentitySecondFactorPromptComponent,
  ],
  templateUrl: './signing-confirm-dialog.component.html',
})
export class SigningConfirmDialogComponent {
  private readonly facade = inject(DocumentSigningFacade);

  readonly open = model.required<boolean>();
  readonly target = input.required<DocumentSigningTarget>();
  /** Where the code was sent. */
  readonly email = input.required<string>();
  readonly usesEmailCode = input(false);
  readonly cancelled = output<void>();

  readonly requestingCode = toSignal(this.facade.requestingCode$, { initialValue: false });
  readonly confirming = toSignal(this.facade.confirming$, { initialValue: false });
  readonly challenge = toSignal(this.facade.secondFactorChallenge$, {
    initialValue: null as SecondFactorChallenge | null,
  });
  readonly error = toSignal(this.facade.error$, { initialValue: null as string | null });
  readonly message = toSignal(this.facade.message$, { initialValue: null as string | null });

  readonly password = signal('');
  readonly secondFactorMethod = signal<Login2faMethod | null>(null);
  readonly secondFactorCode = signal('');
  readonly emailCode = signal('');

  readonly confirmTitle = $localize`:@@documents-signing-confirmTitle:Confirm your identity`;
  readonly codeAriaLabel = $localize`:@@documents-signing-codeLabel:Confirmation code`;

  constructor() {
    // Every confirmation starts with empty fields.
    effect(() => {
      if (this.open()) untracked(() => this.clearFields());
    });
  }

  requestCode(): void {
    this.emailCode.set('');
    this.facade.requestCode(this.target());
  }

  submitConfirmation(): void {
    if (this.confirming()) return;

    if (this.usesEmailCode()) {
      const code = this.emailCode().replace(/\s+/g, '').toUpperCase();

      if (code.length < 6) return;

      this.facade.confirm(this.target(), { code });
      this.emailCode.set('');

      return;
    }

    if (!this.password()) return;

    const challenge = this.challenge();
    const method = this.secondFactorMethod();
    const code = this.secondFactorCode().trim();

    if (challenge && method && method !== 'webauthn') {
      if (!isSecondFactorCodeComplete(method, code)) return;

      this.facade.confirm(this.target(), {
        currentPassword: this.password(),
        code: normalizeSecondFactorCode(method, code),
        method,
      });
    } else {
      this.facade.confirm(this.target(), { currentPassword: this.password() });
    }

    // Second-factor codes are single use.
    this.secondFactorCode.set('');
  }

  /** A security key / passkey answered the step-up. */
  onAssertion(assertion: WebAuthnAssertion): void {
    this.facade.confirm(this.target(), {
      currentPassword: this.password(),
      method: 'webauthn',
      webauthn: assertion,
    });
  }

  private clearFields(): void {
    this.password.set('');
    this.secondFactorCode.set('');
    this.secondFactorMethod.set(null);
    this.emailCode.set('');
  }
}
