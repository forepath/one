import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  APP_AUTHORIZATION_2FA_INVALID_CODE,
  APP_AUTHORIZATION_2FA_REQUIRED_CODE,
  AuthenticationFacade,
  AuthService,
  IDENTITY_AUTH_ENVIRONMENT,
  type AppAuthorizationInfoDto,
  type AppAuthorizationRequestDto,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  readSecondFactorChallenge,
  type AppAuthorizationDecisionDto,
  type AppSecondFactorMethod,
  type IdentityAuthEnvironment,
  type Login2faMethod,
  type WebAuthnAssertion,
  type WebAuthnRequestOptions,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcSectionColumnComponent,
  FpcSectionRowComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { IdentityAuthLegalLinksComponent } from '../auth-legal-links/auth-legal-links.component';
import { IdentityAuthMarkStackComponent } from '../auth-mark-stack/auth-mark-stack.component';
import { IdentityAuthMascotComponent } from '../auth-mascot/auth-mascot.component';
import {
  describePatScope,
  patScopeLevelLabel,
  type PatScopeLevel,
  type PatScopeView,
} from '../scope-labels/pat-scope-labels';
import { IdentitySecondFactorPromptComponent } from '../second-factor-prompt/second-factor-prompt.component';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Navigates the browser to the app (separate for tests). */
export const APP_AUTHORIZE_NAVIGATOR = {
  assign(url: string): void {
    window.location.assign(url);
  },
};

/** Scope of the grant page with its localized resource label (see `describePatScope`). */
export type ScopeView = PatScopeView;

/**
 * GitHub-style grant page: shows the app, the scopes the user can grant (and those they cannot),
 * asks for the second factor when required and sends the user back to the app's registered return URL.
 * An existing, up-to-date authorization skips consent and redirects immediately.
 */
@Component({
  selector: 'identity-auth-app-authorize',
  imports: [
    IdentityAuthMascotComponent,
    IdentityAuthLegalLinksComponent,
    IdentityAuthMarkStackComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcSectionColumnComponent,
    FpcSectionRowComponent,
    FpcSpinnerComponent,
    IdentitySecondFactorPromptComponent,
  ],
  templateUrl: './app-authorize.component.html',
  styleUrls: ['./app-authorize.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class IdentityAppAuthorizeComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly productName = this.environment.productName;

  readonly loading = signal(true);
  readonly submitting = signal(false);
  readonly redirecting = signal(false);
  readonly fatalError = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly info = signal<AppAuthorizationInfoDto | null>(null);
  /** Second factor the page asks for (known up front for TOTP, after the first approve for email). */
  readonly secondFactor = signal<AppSecondFactorMethod | null>(null);
  readonly codeRequested = signal(false);
  /** Offered second factors, preferred first (from the grant info, then from each challenge). */
  readonly secondFactorMethods = signal<AppSecondFactorMethod[]>([]);
  /** WebAuthn request options of the current challenge. */
  readonly webauthnOptions = signal<WebAuthnRequestOptions | null>(null);
  /** Method picked in the second-factor prompt. */
  readonly selectedMethod = signal<Login2faMethod | null>(null);
  readonly user = toSignal(this.authFacade.user$, { initialValue: null });

  readonly code = signal('');
  private request: AppAuthorizationRequestDto | null = null;

  readonly grantableScopes = computed(() => (this.info()?.grantableScopes ?? []).map(describePatScope));
  readonly ungrantableScopes = computed(() => (this.info()?.ungrantableScopes ?? []).map(describePatScope));
  readonly returnHost = computed(() => {
    const url = this.info()?.app.returnUrl;

    try {
      return url ? new URL(url).host : '';
    } catch {
      return '';
    }
  });
  /** The second-factor prompt: up front for an authenticator app, after the first approve otherwise. */
  readonly showCodeInput = computed(
    () => this.secondFactor() === 'totp' || (this.secondFactor() !== null && this.codeRequested()),
  );
  readonly canApprove = computed(() => {
    if (!this.info() || this.grantableScopes().length === 0 || this.submitting()) {
      return false;
    }

    // The security key confirms on its own; approving again only fetches a fresh challenge.
    return (
      !this.showCodeInput() ||
      this.selectedMethod() === 'webauthn' ||
      isSecondFactorCodeComplete(this.selectedMethod() ?? this.secondFactor(), this.code())
    );
  });

  ngOnInit(): void {
    this.authFacade.checkAuthentication();

    const params = this.route.snapshot.queryParamMap;
    const appId = params.get('app_id') ?? '';

    if (!UUID_PATTERN.test(appId)) {
      this.loading.set(false);
      this.fatalError.set(
        $localize`:@@featureAppAuthorize-invalidLink:This authorization link is invalid. Return to the app and try again.`,
      );

      return;
    }

    const method = params.get('code_challenge_method');

    this.request = {
      app_id: appId,
      state: params.get('state') ?? undefined,
      code_challenge: params.get('code_challenge') ?? undefined,
      code_challenge_method: method === 'S256' ? 'S256' : undefined,
    };

    this.authService
      .getAppAuthorization(this.request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (info) => {
          this.info.set(info);
          this.secondFactor.set(info.secondFactor);
          this.secondFactorMethods.set(info.secondFactorMethods ?? (info.secondFactor ? [info.secondFactor] : []));
          this.loading.set(false);

          if (info.alreadyAuthorized) {
            // Up-to-date authorization: no consent needed, go straight back to the app.
            this.decide('approve');
          }
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.fatalError.set(
            error instanceof HttpErrorResponse && (error.status === 404 || error.status === 400)
              ? $localize`:@@featureAppAuthorize-notFound:This app does not exist or the authorization link is invalid.`
              : this.messageOf(error),
          );
        },
      });
  }

  isCodeComplete(): boolean {
    return this.code().trim().length >= 6;
  }

  onApprove(): void {
    if (this.canApprove()) {
      this.decide('approve');
    }
  }

  onDeny(): void {
    this.decide('deny');
  }

  /** A security key / passkey confirmed the approval. */
  onAssertion(assertion: WebAuthnAssertion): void {
    this.decide('approve', assertion);
  }

  private decide(decision: 'approve' | 'deny', assertion?: WebAuthnAssertion): void {
    const info = this.info();

    if (!info || !this.request || this.submitting()) {
      return;
    }

    this.submitting.set(true);
    this.error.set(null);

    this.authService
      .decideAppAuthorization({
        appId: info.app.id,
        decision,
        state: this.request.state,
        codeChallenge: this.request.code_challenge,
        codeChallengeMethod: this.request.code_challenge_method,
        ...(decision === 'approve' ? this.secondFactorProof(assertion) : {}),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ redirectUrl }) => this.redirect(redirectUrl, info.app.returnUrl),
        error: (error: unknown) => {
          this.submitting.set(false);

          const challenge = readSecondFactorChallenge(error, [
            APP_AUTHORIZATION_2FA_REQUIRED_CODE,
            APP_AUTHORIZATION_2FA_INVALID_CODE,
          ]);

          if (challenge) {
            this.secondFactor.set(challenge.method);
            this.secondFactorMethods.set(challenge.methods);
            this.webauthnOptions.set(challenge.webauthn);
            this.codeRequested.set(true);
            this.code.set('');

            if (challenge.code === APP_AUTHORIZATION_2FA_INVALID_CODE) {
              this.error.set(this.messageOf(error));
            }

            return;
          }

          this.error.set(this.messageOf(error));
        },
      });
  }

  /** Second factor of an approval: the assertion, or the code of the selected method. */
  private secondFactorProof(
    assertion?: WebAuthnAssertion,
  ): Pick<AppAuthorizationDecisionDto, 'code' | 'method' | 'webauthn'> {
    if (assertion) {
      return { method: 'webauthn', webauthn: assertion };
    }

    const method = this.selectedMethod();
    const code = this.code().trim();

    if (!this.showCodeInput() || !code || method === 'webauthn') {
      return {};
    }

    return method ? { method, code: normalizeSecondFactorCode(method, code) } : { code };
  }

  /** Defense in depth: only ever leave for the registered return URL's origin. */
  private redirect(redirectUrl: string, returnUrl: string): void {
    try {
      if (new URL(redirectUrl).origin !== new URL(returnUrl).origin) {
        throw new Error('origin mismatch');
      }
    } catch {
      this.submitting.set(false);
      this.error.set($localize`:@@featureAppAuthorize-redirectBlocked:The app returned an unexpected redirect.`);

      return;
    }

    this.redirecting.set(true);
    APP_AUTHORIZE_NAVIGATOR.assign(redirectUrl);
  }

  private messageOf(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const message = (error.error as { message?: unknown } | null)?.message;

      if (typeof message === 'string') {
        return message;
      }

      if (Array.isArray(message)) {
        return message.join(', ');
      }
    }

    return $localize`:@@featureAppAuthorize-unexpectedError:Something went wrong. Please try again.`;
  }

  levelLabel(level: PatScopeLevel | null): string {
    return patScopeLevelLabel(level);
  }
}
