import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import type {
  IdentityAuthEnvironment,
  Login2faMethod,
  WebAuthnAssertion,
  WebAuthnRequestOptions,
} from '@forepath/identity/frontend';
import {
  AuthenticationFacade,
  IDENTITY_AUTH_ENVIRONMENT,
  isSecondFactorCodeComplete,
  loginFailure,
  normalizeSecondFactorCode,
  loginSuccess,
  pendingLoginChallenge,
  pendingLoginPassword,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
} from '@forepath/shared/frontend/ui-components';
import { Actions, ofType } from '@ngrx/effects';
import { Observable } from 'rxjs';
import { take } from 'rxjs/operators';

import { IdentityAuthLegalLinksComponent } from '../auth-legal-links/auth-legal-links.component';
import { IdentityAuthMarkStackComponent } from '../auth-mark-stack/auth-mark-stack.component';
import { IdentityAuthMascotComponent } from '../auth-mascot/auth-mascot.component';
import { IdentitySecondFactorPromptComponent } from '../second-factor-prompt/second-factor-prompt.component';

const LOGIN_2FA_METHODS: readonly Login2faMethod[] = ['email', 'totp', 'webauthn', 'backup_code'];

/**
 * Second step of a password sign-in: the offered second factors (security key / passkey, authenticator app, email
 * code) of the pending challenge. Password and challenge live in memory only; after a reload the user signs in again.
 */
@Component({
  selector: 'identity-auth-login-2fa',
  imports: [
    IdentityAuthMascotComponent,
    IdentityAuthLegalLinksComponent,
    IdentityAuthMarkStackComponent,
    IdentitySecondFactorPromptComponent,
    CommonModule,
    FormsModule,
    RouterModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcSectionRowComponent,
    FpcSectionColumnComponent,
  ],
  styleUrls: ['./login-2fa.component.scss'],
  templateUrl: './login-2fa.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class IdentityLogin2faComponent implements OnInit {
  protected readonly authFacade = inject(AuthenticationFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  private readonly actions$ = inject(Actions);
  private readonly destroyRef = inject(DestroyRef);

  email = '';
  missingPassword = false;

  readonly methods = signal<Login2faMethod[]>([]);
  readonly method = signal<Login2faMethod | null>(null);
  readonly code = signal('');
  readonly webauthnOptions = signal<WebAuthnRequestOptions | null>(null);
  readonly codeValid = computed(() => isSecondFactorCodeComplete(this.method(), this.code()));

  loading$: Observable<boolean> = this.authFacade.loading$;
  error$: Observable<string | null> = this.authFacade.error$;

  get isUsersAuth(): boolean {
    return this.environment.authentication.type === 'users';
  }

  ngOnInit(): void {
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';

    const methodParam = this.route.snapshot.queryParamMap.get('method');
    const fallback: Login2faMethod = LOGIN_2FA_METHODS.includes(methodParam as Login2faMethod)
      ? (methodParam as Login2faMethod)
      : 'email';

    this.applyChallenge(fallback);

    // Challenge redirect is not a failure; clear leftovers from other auth screens.
    this.authFacade.clearError();
    this.authFacade.clearSuccessMessage();

    // The password of the pending sign-in lives in memory only: after a reload the user signs in again.
    this.missingPassword = !pendingLoginPassword.get();

    // A rejected or re-requested second factor comes with a fresh challenge (new WebAuthn request options).
    this.actions$.pipe(ofType(loginFailure), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.code.set('');
      this.applyChallenge(this.method() ?? fallback, false);
    });

    this.actions$.pipe(ofType(loginSuccess), take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      pendingLoginPassword.clear();
      pendingLoginChallenge.clear();
    });
  }

  /** Submits the code of the selected method (security keys submit through {@link onAssertion}). */
  onSubmit(): void {
    const method = this.method();

    if (this.missingPassword || !method || method === 'webauthn' || !this.codeValid()) {
      return;
    }

    this.authFacade.loginWithSecondFactor(this.email, pendingLoginPassword.get() ?? '', {
      method,
      code: normalizeSecondFactorCode(method, this.code()),
    });
  }

  onAssertion(assertion: WebAuthnAssertion): void {
    if (this.missingPassword) {
      return;
    }

    this.authFacade.loginWithSecondFactor(this.email, pendingLoginPassword.get() ?? '', {
      method: 'webauthn',
      webauthn: assertion,
    });
  }

  onCancel(): void {
    pendingLoginPassword.clear();
    pendingLoginChallenge.clear();
    this.authFacade.clearError();
    void this.router.navigate(['/login']);
  }

  private applyChallenge(fallback: Login2faMethod, resetMethod = true): void {
    const challenge = pendingLoginChallenge.get();

    this.methods.set(challenge?.methods ?? [fallback]);
    this.webauthnOptions.set(challenge?.webauthn ?? null);

    if (resetMethod) {
      this.method.set(challenge?.method ?? fallback);
    }
  }
}
