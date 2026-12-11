import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  addWebAuthnCredentialSuccess,
  AuthenticationFacade,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  removeWebAuthnCredentialSuccess,
  WEBAUTHN_CLIENT,
  renameWebAuthnCredentialSuccess,
  type Login2faMethod,
  type SecondFactorChallenge,
  type SecondFactorProof,
  type TwoFactorStatus,
  type WebAuthnAssertion,
  type WebAuthnCredential,
} from '@forepath/identity/frontend';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcDropdownComponent,
  FpcDropdownItemComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListComponent,
  FpcListItemComponent,
} from '@forepath/shared/frontend/ui-components';
import { Actions, ofType } from '@ngrx/effects';

import { IdentitySecondFactorPromptComponent } from '../../../second-factor-prompt/second-factor-prompt.component';

/** Open form of the section: add a credential, or remove / rename the credential with `id`. */
type WebAuthnAction = { kind: 'add' } | { kind: 'remove'; id: string } | { kind: 'rename'; id: string };

/**
 * Security keys and passkeys (WebAuthn) of the signed-in user in the security settings: list, add (password, the
 * current second factor when the account has a strong one, then the browser prompt), rename and remove (password and
 * a current second factor). Adding needs a browser: the desktop apps show a hint instead.
 */
@Component({
  selector: 'identity-auth-webauthn-settings',
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcDropdownComponent,
    FpcDropdownItemComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListComponent,
    FpcListItemComponent,
    IdentitySecondFactorPromptComponent,
  ],
  templateUrl: './webauthn-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class IdentityWebAuthnSettingsComponent implements OnInit {
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly actions$ = inject(Actions);
  private readonly destroyRef = inject(DestroyRef);

  readonly status = input.required<TwoFactorStatus>();
  readonly loading = input(false);

  readonly credentials = toSignal(this.authFacade.webauthnCredentials$, { initialValue: [] as WebAuthnCredential[] });
  readonly challenge = toSignal(this.authFacade.webauthnChallenge$, {
    initialValue: null as SecondFactorChallenge | null,
  });

  readonly webauthnUsable = inject(WEBAUTHN_CLIENT).isUsable();
  readonly action = signal<WebAuthnAction | null>(null);
  readonly name = signal('');
  readonly currentPassword = signal('');
  readonly method = signal<Login2faMethod | null>(null);
  readonly code = signal('');

  readonly defaultName = $localize`:@@featureWebauthnSettings-defaultName:Security key`;
  readonly moreActionsLabel = $localize`:@@featureWebauthnSettings-moreActions:More actions`;
  readonly renameLabel = $localize`:@@featureWebauthnSettings-rename:Rename`;
  readonly removeLabel = $localize`:@@featureWebauthnSettings-remove:Remove`;
  readonly notAvailableMessage = $localize`:@@featureWebauthnSettings-notAvailable:Security keys and passkeys are not set up on this server.`;
  readonly desktopHintMessage = $localize`:@@featureWebauthnSettings-desktopHint:Security keys and passkeys can be added and used in the web console in your browser, not in this app.`;
  readonly desktopWarningMessage = $localize`:@@featureWebauthnSettings-desktopWarning:Your account has no authenticator app. The desktop apps cannot use security keys or passkeys, so you cannot sign in there. Set up an authenticator app to sign in on desktop.`;

  ngOnInit(): void {
    this.authFacade.loadWebAuthnCredentials();

    this.actions$
      .pipe(
        ofType(addWebAuthnCredentialSuccess, removeWebAuthnCredentialSuccess, renameWebAuthnCredentialSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.closeForm());

    this.destroyRef.onDestroy(() => this.authFacade.clearWebAuthnChallenge());
  }

  isAction(kind: WebAuthnAction['kind'], id?: string): boolean {
    const action = this.action();

    return !!action && action.kind === kind && (id === undefined || ('id' in action && action.id === id));
  }

  /** WebAuthn is the account's only strong factor: the desktop apps cannot sign it in. */
  webauthnOnly(): boolean {
    return (this.status().webauthnEnabled ?? false) && !this.status().totpEnabled;
  }

  deviceLabel(credential: WebAuthnCredential): string {
    return credential.deviceType === 'multiDevice'
      ? $localize`:@@featureWebauthnSettings-passkey:Passkey`
      : $localize`:@@featureWebauthnSettings-securityKey:Security key`;
  }

  onShowAdd(): void {
    this.openForm({ kind: 'add' });
    this.name.set(this.defaultName);
  }

  onShowRemove(credential: WebAuthnCredential): void {
    this.openForm({ kind: 'remove', id: credential.id });
  }

  onShowRename(credential: WebAuthnCredential): void {
    this.openForm({ kind: 'rename', id: credential.id });
    this.name.set(credential.name);
  }

  canSubmit(): boolean {
    const action = this.action();

    if (!action || this.loading()) {
      return false;
    }

    if (action.kind === 'rename') {
      return this.name().trim().length > 0;
    }

    if (this.currentPassword().length === 0 || (action.kind === 'add' && this.name().trim().length === 0)) {
      return false;
    }

    // Once a code-based second factor is asked for, the code must be complete.
    const method = this.method();

    return !this.challenge() || method === 'webauthn' || isSecondFactorCodeComplete(method, this.code());
  }

  onSubmit(proof?: SecondFactorProof): void {
    const action = this.action();

    if (!action || (!proof && !this.canSubmit())) {
      return;
    }

    if (action.kind === 'rename') {
      this.authFacade.renameWebAuthnCredential(action.id, this.name().trim());

      return;
    }

    const secondFactor = proof ?? this.codeProof();

    if (action.kind === 'add') {
      this.authFacade.addWebAuthnCredential(this.currentPassword(), this.name().trim(), secondFactor);
    } else {
      this.authFacade.removeWebAuthnCredential(action.id, this.currentPassword(), secondFactor);
    }

    // A code is single use; the password stays for a retry until the form closes.
    this.code.set('');
  }

  onAssertion(assertion: WebAuthnAssertion): void {
    this.onSubmit({ method: 'webauthn', webauthn: assertion });
  }

  closeForm(): void {
    this.action.set(null);
    this.name.set('');
    this.currentPassword.set('');
    this.code.set('');
    this.method.set(null);
    this.authFacade.clearWebAuthnChallenge();
  }

  private openForm(action: WebAuthnAction): void {
    this.closeForm();
    this.authFacade.clearTwoFactorMessages();
    this.action.set(action);
  }

  private codeProof(): SecondFactorProof | undefined {
    const method = this.method();
    const code = this.code().trim();

    if (!this.challenge() || !method || method === 'webauthn' || !code) {
      return undefined;
    }

    return { method, code: normalizeSecondFactorCode(method, code) };
  }
}
