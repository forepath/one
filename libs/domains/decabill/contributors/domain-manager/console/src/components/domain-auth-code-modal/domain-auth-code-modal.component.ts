import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  SECOND_FACTOR,
  type SecondFactorChallenge,
  type SecondFactorMethod,
  SecondFactorPromptDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { CLIPBOARD } from '@forepath/shared/frontend/util-contributor-ui';

import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import type { RegisteredDomain } from '../../types/domain-manager.types';
import type { DomainChangeFailure, DomainStepUp } from '../../types/domain-requests.types';

/** Shows the transfer code of a domain after the account password (and second factor) was entered again. */
@Component({
  selector: 'decabill-domain-auth-code-modal',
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
    SecondFactorPromptDirective,
  ],
  templateUrl: './domain-auth-code-modal.component.html',
})
export class DomainAuthCodeModalComponent {
  private readonly facade = inject(DomainManagerFacade);
  private readonly secondFactor = inject(SECOND_FACTOR);
  private readonly clipboard = inject(CLIPBOARD);

  readonly open = model(false);
  readonly domain = input.required<RegisteredDomain>();

  readonly title = $localize`:@@domain-manager-authCodeTitle:Transfer code`;
  readonly password = signal('');
  readonly challenge = signal<SecondFactorChallenge | null>(null);
  readonly method = signal<SecondFactorMethod | null>(null);
  readonly code = signal('');
  /** Only here and never in the state. */
  readonly authCode = signal<string | null>(null);
  readonly busy = toSignal(this.facade.busy$('authCode'), { initialValue: false });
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
    this.facade
      .changed$('revealAuthCode')
      .pipe(takeUntilDestroyed())
      .subscribe(({ authCode }) => {
        this.password.set('');
        this.challenge.set(null);
        this.authCode.set(authCode);
      });
    this.facade
      .refused$('authCode')
      .pipe(takeUntilDestroyed())
      .subscribe((failure) => this.onRefused(failure));
  }

  submit(): void {
    const method = this.method();
    const code = this.code().trim();

    if (this.challenge() && method && method !== 'webauthn') {
      if (!this.secondFactor.isCodeComplete(method, code)) return;

      this.request({ method, code: this.secondFactor.normalizeCode(method, code) });
    } else {
      this.request({});
    }
  }

  onAssertion(webauthn: object): void {
    this.request({ method: 'webauthn', webauthn });
  }

  copy(): void {
    const code = this.authCode();

    if (code) void this.clipboard.copy(code);
  }

  private request(proof: DomainStepUp): void {
    if (this.busy()) return;

    this.error.set(null);
    // Second-factor codes are single use.
    this.code.set('');
    this.facade.change({
      kind: 'revealAuthCode',
      domainId: this.domain().id,
      proof: { ...proof, currentPassword: this.password() || undefined },
    });
  }

  private onRefused({ message, challenge }: DomainChangeFailure): void {
    const isFirst = challenge !== null && !this.challenge();

    if (challenge) this.challenge.set(challenge);

    // The first answer only asks for the second factor.
    this.error.set(isFirst ? null : message);
  }
}
