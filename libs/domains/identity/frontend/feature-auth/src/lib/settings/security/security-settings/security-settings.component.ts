import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import type { IdentityAuthEnvironment } from '@forepath/identity/frontend';
import {
  AuthenticationFacade,
  changePasswordSuccess,
  confirmTotpSuccess,
  disableTotpSuccess,
  enableEmail2faSuccess,
  IDENTITY_AUTH_ENVIRONMENT,
  type TotpSetup,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormTextDirective,
  FpcLabelComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcOtpInputComponent,
  FpcPageHeaderComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { Actions, ofType } from '@ngrx/effects';
import QRCode from 'qrcode';
import { filter } from 'rxjs/operators';

import { IdentityBackupCodesSettingsComponent } from '../backup-codes-settings/backup-codes-settings.component';
import { IdentityWebAuthnSettingsComponent } from '../webauthn-settings/webauthn-settings.component';

function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  const newPassword = control.get('newPassword')?.value;
  const confirmation = control.get('newPasswordConfirmation')?.value;

  if (!newPassword || !confirmation || newPassword === confirmation) {
    return null;
  }

  return { passwordsMismatch: true };
}

@Component({
  selector: 'identity-auth-security-settings',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormTextDirective,
    FpcLabelComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcOtpInputComponent,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    IdentityWebAuthnSettingsComponent,
    IdentityBackupCodesSettingsComponent,
  ],
  templateUrl: './security-settings.component.html',
  styleUrl: './security-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class IdentitySecuritySettingsComponent implements OnInit {
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly actions$ = inject(Actions);
  private readonly notify = inject(NotifyService);

  readonly pageTitle = $localize`:@@featureSecuritySettings-title:Security settings`;
  readonly loadingLabel = $localize`:@@featureSecuritySettings-loading:Loading...`;
  readonly authNotAvailableMessage = $localize`:@@featureSecuritySettings-authNotAvailable:Two-factor authentication settings are only available for users authentication.`;

  readonly status = toSignal(this.authFacade.twoFactorStatus$, { initialValue: null });
  readonly loading = toSignal(this.authFacade.twoFactorLoading$, { initialValue: false });
  readonly error = toSignal(this.authFacade.twoFactorError$, { initialValue: null as string | null });
  readonly totpSetup = toSignal(this.authFacade.totpSetup$, { initialValue: null as TotpSetup | null });

  readonly email2faPending = signal(false);
  readonly qrDataUrl = signal<string | null>(null);
  readonly showDisableTotp = signal(false);
  readonly showDisableEmail = signal(false);
  readonly showSetupTotp = signal(false);
  readonly showChangePassword = signal(false);

  emailConfirmForm!: FormGroup;
  emailDisableForm!: FormGroup;
  totpSetupForm!: FormGroup;
  totpConfirmForm!: FormGroup;
  totpDisableForm!: FormGroup;
  changePasswordForm!: FormGroup;

  get isUsersAuth(): boolean {
    return this.environment.authentication.type === 'users';
  }

  ngOnInit(): void {
    this.emailConfirmForm = this.fb.group({
      code: ['', [Validators.required, Validators.pattern(/^[A-Z0-9]{6}$/)]],
    });
    this.emailDisableForm = this.fb.group({
      currentPassword: ['', [Validators.required]],
    });
    this.totpSetupForm = this.fb.group({
      currentPassword: ['', [Validators.required]],
    });
    this.totpConfirmForm = this.fb.group({
      code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    });
    // Step-up: disabling the authenticator needs a current code and the account password.
    this.totpDisableForm = this.fb.group({
      currentPassword: ['', [Validators.required]],
      code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    });
    this.changePasswordForm = this.fb.group(
      {
        currentPassword: ['', [Validators.required]],
        newPassword: ['', [Validators.required, Validators.minLength(8)]],
        newPasswordConfirmation: ['', [Validators.required, Validators.minLength(8)]],
      },
      { validators: passwordsMatchValidator },
    );

    if (this.isUsersAuth) {
      this.authFacade.loadTwoFactorStatus();
    }

    this.destroyRef.onDestroy(() => {
      this.authFacade.clearTwoFactorMessages();
    });

    // Done security changes (2FA on / off, passkeys, password) are toasts; errors stay inline next to the forms.
    this.authFacade.twoFactorSuccessMessage$
      .pipe(
        filter((message): message is string => !!message),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((message) => {
        this.notify.success(message);
        this.authFacade.clearTwoFactorMessages();
      });

    this.actions$.pipe(ofType(enableEmail2faSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(({ pending }) => {
      if (pending) {
        this.email2faPending.set(true);
      } else {
        this.email2faPending.set(false);
        this.emailConfirmForm.reset({ code: '' });
      }
    });

    this.actions$.pipe(ofType(confirmTotpSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.totpConfirmForm.reset({ code: '' });
      this.totpSetupForm.reset({ currentPassword: '' });
      this.showSetupTotp.set(false);
      this.qrDataUrl.set(null);
    });

    this.actions$.pipe(ofType(disableTotpSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.showDisableTotp.set(false);
      this.totpDisableForm.reset({ currentPassword: '', code: '' });
    });

    this.actions$.pipe(ofType(changePasswordSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.showChangePassword.set(false);
      this.changePasswordForm.reset({
        currentPassword: '',
        newPassword: '',
        newPasswordConfirmation: '',
      });
    });

    this.authFacade.totpSetup$
      .pipe(
        filter((setup): setup is TotpSetup => !!setup),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((setup) => {
        this.showSetupTotp.set(false);
        void QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 200 }).then((url) => {
          this.qrDataUrl.set(url);
        });
      });
  }

  onEnableEmail2fa(): void {
    this.authFacade.clearTwoFactorMessages();
    this.authFacade.enableEmail2fa();
  }

  onConfirmEmail2fa(): void {
    if (this.emailConfirmForm.invalid) {
      this.emailConfirmForm.markAllAsTouched();

      return;
    }

    const code = String(this.emailConfirmForm.get('code')?.value ?? '').toUpperCase();

    this.authFacade.enableEmail2fa(code);
  }

  onShowDisableEmail(): void {
    if (this.status()?.forceEnabled) {
      return;
    }

    this.showDisableEmail.set(true);
    this.authFacade.clearTwoFactorMessages();
  }

  onDisableEmail2fa(): void {
    if (this.status()?.forceEnabled) {
      return;
    }

    if (this.emailDisableForm.invalid) {
      this.emailDisableForm.markAllAsTouched();

      return;
    }

    const currentPassword = String(this.emailDisableForm.get('currentPassword')?.value ?? '');

    this.authFacade.disableEmail2fa(currentPassword);
    this.showDisableEmail.set(false);
    this.email2faPending.set(false);
    this.emailDisableForm.reset({ currentPassword: '' });
  }

  onShowChangePassword(): void {
    this.showChangePassword.set(true);
    this.authFacade.clearTwoFactorMessages();
  }

  onCancelChangePassword(): void {
    this.showChangePassword.set(false);
    this.changePasswordForm.reset({ currentPassword: '', newPassword: '', newPasswordConfirmation: '' });
  }

  onChangePassword(): void {
    if (this.changePasswordForm.invalid) {
      this.changePasswordForm.markAllAsTouched();

      return;
    }

    const currentPassword = String(this.changePasswordForm.get('currentPassword')?.value ?? '');
    const newPassword = String(this.changePasswordForm.get('newPassword')?.value ?? '');
    const newPasswordConfirmation = String(this.changePasswordForm.get('newPasswordConfirmation')?.value ?? '');

    this.authFacade.clearTwoFactorMessages();
    this.authFacade.changePassword(currentPassword, newPassword, newPasswordConfirmation);
  }

  onShowSetupTotp(): void {
    this.showSetupTotp.set(true);
    this.authFacade.clearTwoFactorMessages();
  }

  /** Closes the authenticator setup (password step or QR / confirm step) without enabling anything. */
  onCancelSetupTotp(): void {
    this.showSetupTotp.set(false);
    this.totpSetupForm.reset({ currentPassword: '' });
    this.totpConfirmForm.reset({ code: '' });
    this.qrDataUrl.set(null);
    this.authFacade.cancelTotpSetup();
  }

  onSetupTotp(): void {
    if (this.totpSetupForm.invalid) {
      this.totpSetupForm.markAllAsTouched();

      return;
    }

    const currentPassword = String(this.totpSetupForm.get('currentPassword')?.value ?? '');

    this.authFacade.clearTwoFactorMessages();
    this.qrDataUrl.set(null);
    this.authFacade.setupTotp(currentPassword);
  }

  onConfirmTotp(): void {
    if (this.totpConfirmForm.invalid) {
      this.totpConfirmForm.markAllAsTouched();

      return;
    }

    const code = String(this.totpConfirmForm.get('code')?.value ?? '');

    this.authFacade.confirmTotp(code);
  }

  onShowDisableTotp(): void {
    this.showDisableTotp.set(true);
    this.authFacade.clearTwoFactorMessages();
  }

  onDisableTotp(): void {
    if (this.totpDisableForm.invalid) {
      this.totpDisableForm.markAllAsTouched();

      return;
    }

    const code = String(this.totpDisableForm.get('code')?.value ?? '');
    const currentPassword = String(this.totpDisableForm.get('currentPassword')?.value ?? '');

    this.authFacade.disableTotp(code, currentPassword);
  }
}
