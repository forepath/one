import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AuthenticationFacade,
  AuthService,
  IDENTITY_AUTH_ENVIRONMENT,
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  PersonalAccessTokensFacade,
  storeConsoleReturnUrl,
  type CreatePersonalAccessTokenDto,
  type IdentityAuthEnvironment,
  type Login2faMethod,
  type PersonalAccessTokenResponseDto,
  type SecondFactorChallenge,
  type WebAuthnAssertion,
  type TwoFactorStatus,
  type UpdatePersonalAccessTokenDto,
} from '@forepath/identity/frontend';
import {
  FpcDatePipe,
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcOtpInputComponent,
  FpcFormTextDirective,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcSearchFieldComponent,
  FpcTableCellDirective,
  FpcTooltipComponent,
  fpcCopyText,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { combineLatestWith, filter, firstValueFrom, map, of, pairwise, withLatestFrom } from 'rxjs';

import { SHARED_DL_EDIT, SHARED_DL_REVOKE, sharedBulkSummary, sharedCopyIdItem } from '../data-list';
import { filterPatScopeOptions, toPatScopeOptions } from '../scope-labels/pat-scope-labels';
import { IdentitySecondFactorPromptComponent } from '../second-factor-prompt/second-factor-prompt.component';

type TokenFormState = {
  name: string;
  scopes: string[];
  expiresAt: string;
  /** Create only (step-up): the account password. */
  currentPassword: string;
  /** Create only (step-up): the second-factor code when login 2FA is enrolled. */
  code: string;
};

const emptyForm = (): TokenFormState => ({
  name: '',
  scopes: [],
  expiresAt: '',
  currentPassword: '',
  code: '',
});

@Component({
  selector: 'identity-auth-token-manager',
  imports: [
    CommonModule,
    IdentitySecondFactorPromptComponent,
    FpcDatePipe,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcOtpInputComponent,
    FpcFormTextDirective,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSearchFieldComponent,
    FpcTableCellDirective,
    FpcTooltipComponent,
  ],
  templateUrl: './token-manager.component.html',
  styleUrls: ['./token-manager.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class IdentityTokenManagerComponent implements OnInit {
  private readonly facade = inject(PersonalAccessTokensFacade);
  private readonly authService = inject(AuthService);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly environment = inject<IdentityAuthEnvironment>(IDENTITY_AUTH_ENVIRONMENT);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * Creating a token is a step-up action: password accounts (users mode) confirm with their password and, when login
   * 2FA is enrolled, a current code; SAML sessions must be recent (the API answers `STEP_UP_REQUIRED` otherwise).
   */
  readonly requiresPassword = this.environment.authentication.type === 'users';
  readonly isSaml = this.environment.authentication.type === 'saml';
  readonly twoFactorStatus = toSignal(this.authFacade.twoFactorStatus$, {
    initialValue: null as TwoFactorStatus | null,
  });
  readonly requiresSecondFactor = computed(() => this.requiresPassword && !!this.twoFactorStatus()?.method);
  /**
   * Authenticator codes exist before submitting; email codes are only sent when the server asks for the second
   * factor (first submit without a code answers STEP_UP_2FA_REQUIRED and mails the code).
   */
  readonly secondFactorCodeRequiredUpfront = computed(
    () => this.requiresSecondFactor() && this.twoFactorStatus()?.method === 'totp',
  );
  /** Second factor the API asked for on the last submit (offered methods, WebAuthn request options). */
  readonly secondFactorChallenge = toSignal(this.facade.secondFactorChallenge$, {
    initialValue: null as SecondFactorChallenge | null,
  });
  /** Method picked in the second-factor prompt of the open modal. */
  readonly secondFactorMethod = signal<Login2faMethod | null>(null);
  readonly stepUpRequired = toSignal(this.facade.stepUpRequired$, { initialValue: false });

  readonly createTokenModalOpen = signal(false);
  readonly editTokenModalOpen = signal(false);
  readonly revokeTokenModalOpen = signal(false);

  /** Modal footer Cancel (3.38 R14: [Cancel `dark`, Primary]); the shared identity unit exists in every console. */

  readonly pageTitle = $localize`:@@featureTokenManager-title:Personal access tokens`;
  readonly addTokenTitle = $localize`:@@featureTokenManager-addTokenTitle:Create token`;
  readonly searchPlaceholder = $localize`:@@featureTokenManager-searchPlaceholder:Search tokens`;
  readonly emptyMessage = $localize`:@@featureTokenManager-empty:No personal access tokens yet`;

  readonly searchQuery = signal('');
  readonly searchQuery$ = toObservable(this.searchQuery);
  readonly copied = signal(false);

  readonly tokens$ = this.facade.tokens$.pipe(
    combineLatestWith(this.searchQuery$),
    map(([tokens, searchQuery]) => {
      if (!searchQuery.trim()) {
        return tokens;
      }

      const normalized = searchQuery.trim().toLowerCase();

      return tokens.filter((token) => `${token.name} ${token.scopes.join(' ')}`.toLowerCase().includes(normalized));
    }),
  );

  readonly loading$ = this.facade.loading$;
  readonly error$ = this.facade.error$;
  readonly saving$ = this.facade.saving$;
  readonly revoking$ = this.facade.revoking$;
  readonly scopes$ = this.facade.scopes$;
  readonly scopesLoading$ = this.facade.scopesLoading$;
  readonly lastCreatedPlaintext$ = this.facade.lastCreatedPlaintext$;

  readonly tokens = toSignal(this.tokens$, { initialValue: [] as PersonalAccessTokenResponseDto[] });
  readonly error = toSignal(this.error$, { initialValue: null as string | null });
  readonly scopes = toSignal(this.scopes$, { initialValue: [] });
  /** Scopes with their localized resource labels. */
  readonly scopeOptions = computed(() => toPatScopeOptions(this.scopes()));
  readonly scopeSearch = signal('');
  readonly filteredScopes = computed(() => filterPatScopeOptions(this.scopeOptions(), this.scopeSearch()));
  readonly scopeSearchPlaceholder = $localize`:@@featureScopePicker-searchPlaceholder:Search scopes`;
  readonly lastCreatedPlaintext = toSignal(this.lastCreatedPlaintext$, { initialValue: null as string | null });

  // Table (3.38: State column, ⋮ row actions, bulk Revoke via the single-token endpoint)
  readonly revokeLabel = $localize`:@@featureTokenManager-revoke:Revoke`;

  readonly selectedTokenIds = signal<readonly string[]>([]);
  readonly bulkBusy = signal(false);
  readonly bulkRevokeOpen = signal(false);
  readonly bulkResult = signal<{ tone: 'success' | 'warning' | 'danger'; message: string } | null>(null);

  readonly selectedTokens = computed(() => {
    const ids = new Set(this.selectedTokenIds());

    return this.tokens().filter((token) => ids.has(token.id));
  });

  readonly columns: FpcTableColumn<PersonalAccessTokenResponseDto>[] = [
    {
      id: 'state',
      label: $localize`:@@featureTokenManager-colState:State`,
      type: 'state',
      state: (token) =>
        token.revokedAt
          ? { label: $localize`:@@featureTokenManager-stateRevoked:Revoked`, tone: 'neutral', icon: 'slash-circle' }
          : token.expiresAt && new Date(token.expiresAt).getTime() < Date.now()
            ? { label: $localize`:@@featureTokenManager-stateExpired:Expired`, tone: 'danger', icon: 'calendar-x' }
            : { label: $localize`:@@featureTokenManager-stateActive:Active`, tone: 'success', icon: 'key' },
    },
    {
      id: 'name',
      label: $localize`:@@featureTokenManager-nameLabel:Name`,
      value: (token) => token.name,
      required: true,
      priority: 1,
    },
    {
      id: 'scopes',
      label: $localize`:@@featureTokenManager-scopesLabel:Scopes`,
      priority: 1,
    },
    {
      id: 'created',
      label: $localize`:@@featureTokenManager-colCreated:Created`,
      value: (token) => token.createdAt,
      priority: 2,
    },
    {
      id: 'expires',
      label: $localize`:@@featureTokenManager-colExpires:Expires`,
      value: (token) => token.expiresAt ?? '',
      priority: 2,
    },
    {
      id: 'lastUsed',
      label: $localize`:@@featureTokenManager-colLastUsed:Last used`,
      value: (token) => token.lastUsedAt ?? '',
      priority: 3,
    },
  ];

  readonly tokenRowMenu = (): FpcMenuItem[] => [
    { id: 'edit', label: SHARED_DL_EDIT, icon: 'pencil' },
    sharedCopyIdItem(),
    { id: 'revoke', label: SHARED_DL_REVOKE, icon: 'trash', danger: true, dividerBefore: true },
  ];

  createForm = emptyForm();
  editForm = emptyForm();
  tokenToEdit: PersonalAccessTokenResponseDto | null = null;
  tokenToRevoke: PersonalAccessTokenResponseDto | null = null;

  ngOnInit(): void {
    this.facade.load();
    this.facade.loadScopes();

    if (this.requiresPassword) {
      this.authFacade.loadTwoFactorStatus();
    }

    this.saving$
      .pipe(
        pairwise(),
        filter(([wasSaving, saving]) => wasSaving && !saving),
        withLatestFrom(this.error$ ?? of(null)),
        filter(([, error]) => !error),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (!this.tokenToEdit) {
          return;
        }

        this.facade.clearSecondFactor();
        this.editTokenModalOpen.set(false);
        this.tokenToEdit = null;
        this.editForm = emptyForm();
      });
  }

  /** Reloads the tokens (table toolbar refresh). */
  onRefresh(): void {
    this.facade.load();
  }

  onAddToken(): void {
    this.facade.clearSecondFactor();
    this.secondFactorMethod.set(null);
    this.createForm = emptyForm();
    this.facade.clearCreatedPlaintext();
    this.copied.set(false);
    this.scopeSearch.set('');
    this.createTokenModalOpen.set(true);
  }

  onSubmitCreateToken(): void {
    if (!this.isCreateFormValid()) {
      return;
    }

    const dto: CreatePersonalAccessTokenDto = {
      name: this.createForm.name.trim(),
      scopes: [...this.createForm.scopes],
    };

    if (this.createForm.expiresAt.trim()) {
      dto.expiresAt = new Date(this.createForm.expiresAt).toISOString();
    }

    if (this.requiresPassword) {
      dto.currentPassword = this.createForm.currentPassword;
    }

    Object.assign(dto, this.secondFactorProof(this.createForm.code));
    this.facade.create(dto);
    // A code is single use; the password stays for a retry until the modal closes.
    this.createForm.code = '';
  }

  /** Create form: name, scopes and the step-up fields this account needs. */
  isCreateFormValid(): boolean {
    return (
      this.isFormValid(this.createForm) &&
      (!this.requiresPassword || this.createForm.currentPassword.length > 0) &&
      this.secondFactorCodeReady(this.createForm.code)
    );
  }

  /** A security key / passkey answered the create step-up: submit again with the assertion. */
  onCreateAssertion(assertion: WebAuthnAssertion): void {
    this.submitWithAssertion(assertion, 'create');
  }

  onEditAssertion(assertion: WebAuthnAssertion): void {
    this.submitWithAssertion(assertion, 'edit');
  }

  /** Code (and its method) for the request: once a challenge offered methods, the picked one is named. */
  private secondFactorProof(code: string): { code?: string; method?: Login2faMethod } {
    const trimmed = code.trim();
    const method = this.secondFactorMethod();

    if (!this.requiresSecondFactor() || !trimmed || method === 'webauthn') {
      return {};
    }

    if (!this.secondFactorChallenge() || !method) {
      return { code: trimmed };
    }

    return { code: normalizeSecondFactorCode(method, trimmed), method };
  }

  /** With a challenge on screen, a code method needs its code; the security key submits on its own. */
  private secondFactorCodeReady(code: string): boolean {
    if (!this.secondFactorChallenge()) {
      return !this.secondFactorCodeRequiredUpfront() || code.trim().length > 0;
    }

    const method = this.secondFactorMethod();

    return method === 'webauthn' || isSecondFactorCodeComplete(method, code);
  }

  private submitWithAssertion(assertion: WebAuthnAssertion, target: 'create' | 'edit'): void {
    const proof = { method: 'webauthn' as const, webauthn: assertion };

    if (target === 'create') {
      const dto: CreatePersonalAccessTokenDto = {
        name: this.createForm.name.trim(),
        scopes: [...this.createForm.scopes],
        ...proof,
      };

      if (this.createForm.expiresAt.trim()) {
        dto.expiresAt = new Date(this.createForm.expiresAt).toISOString();
      }

      if (this.requiresPassword) {
        dto.currentPassword = this.createForm.currentPassword;
      }

      this.facade.create(dto);

      return;
    }

    if (!this.tokenToEdit) {
      return;
    }

    this.facade.update(this.tokenToEdit.id, {
      name: this.editForm.name.trim(),
      scopes: [...this.editForm.scopes],
      ...(this.requiresPassword ? { currentPassword: this.editForm.currentPassword } : {}),
      ...proof,
    });
  }

  /** SAML step-up: sign in again (returning to this page), then create the token within the next minutes. */
  onSignInAgain(): void {
    storeConsoleReturnUrl(this.router.url);
    this.authFacade.login();
  }

  onCreateDone(): void {
    this.facade.clearSecondFactor();
    this.facade.clearCreatedPlaintext();
    this.createTokenModalOpen.set(false);
    this.createForm = emptyForm();
    this.copied.set(false);
  }

  onEditToken(token: PersonalAccessTokenResponseDto): void {
    this.facade.clearSecondFactor();
    this.secondFactorMethod.set(null);
    this.tokenToEdit = token;
    this.editForm = {
      ...emptyForm(),
      name: token.name,
      scopes: [...token.scopes],
    };
    this.scopeSearch.set('');
    this.editTokenModalOpen.set(true);
  }

  /** Adding scopes to an existing token needs the same step-up as creating one (removing scopes does not). */
  editWidensScopes(): boolean {
    const token = this.tokenToEdit;

    return !!token && this.editForm.scopes.some((scope) => !token.scopes.includes(scope));
  }

  /** Edit form: name, scopes and, when scopes are added, the step-up fields this account needs. */
  isEditFormValid(): boolean {
    if (!this.isFormValid(this.editForm)) {
      return false;
    }

    if (!this.editWidensScopes()) {
      return true;
    }

    return (
      (!this.requiresPassword || this.editForm.currentPassword.length > 0) &&
      this.secondFactorCodeReady(this.editForm.code)
    );
  }

  onSubmitEditToken(): void {
    if (!this.tokenToEdit || !this.isEditFormValid()) {
      return;
    }

    const dto: UpdatePersonalAccessTokenDto = {
      name: this.editForm.name.trim(),
      scopes: [...this.editForm.scopes],
    };

    if (this.editWidensScopes()) {
      if (this.requiresPassword) {
        dto.currentPassword = this.editForm.currentPassword;
      }

      Object.assign(dto, this.secondFactorProof(this.editForm.code));
    }

    this.facade.update(this.tokenToEdit.id, dto);
    // A code is single use; the password stays for a retry until the modal closes.
    this.editForm.code = '';
  }

  cancelEditToken(): void {
    this.facade.clearSecondFactor();
    this.editTokenModalOpen.set(false);
    this.tokenToEdit = null;
    this.editForm = emptyForm();
  }

  onRevokeToken(token: PersonalAccessTokenResponseDto): void {
    this.tokenToRevoke = token;
    this.revokeTokenModalOpen.set(true);
  }

  confirmRevokeToken(): void {
    if (!this.tokenToRevoke) {
      return;
    }

    this.facade.revoke(this.tokenToRevoke.id);
    this.revokeTokenModalOpen.set(false);
    this.tokenToRevoke = null;
  }

  cancelRevokeToken(): void {
    this.revokeTokenModalOpen.set(false);
    this.tokenToRevoke = null;
  }

  toggleScope(form: TokenFormState, scope: string, checked: boolean): void {
    if (checked) {
      form.scopes = [...new Set([...form.scopes, scope])];

      return;
    }

    form.scopes = form.scopes.filter((item) => item !== scope);
  }

  isScopeSelected(form: TokenFormState, scope: string): boolean {
    return form.scopes.includes(scope);
  }

  selectedScopeCount(form: TokenFormState): number {
    return this.scopes().filter((item) => form.scopes.includes(item.scope)).length;
  }

  areAllScopesSelected(form: TokenFormState): boolean {
    const visible = this.filteredScopes();

    return visible.length > 0 && visible.every((item) => form.scopes.includes(item.scope));
  }

  areSomeScopesSelected(form: TokenFormState): boolean {
    const visible = this.filteredScopes();
    const count = visible.filter((item) => form.scopes.includes(item.scope)).length;

    return count > 0 && count < visible.length;
  }

  /** Selects or clears the scopes currently shown by the search filter. */
  toggleAllScopes(form: TokenFormState, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const visible = this.filteredScopes().map((item) => item.scope);

    form.scopes = checked
      ? [...new Set([...form.scopes, ...visible])]
      : form.scopes.filter((item) => !visible.includes(item));
  }

  isFormValid(form: TokenFormState): boolean {
    return form.name.trim().length > 0 && form.scopes.length > 0;
  }

  async copyPlaintext(): Promise<void> {
    const plaintext = this.lastCreatedPlaintext();

    if (!plaintext || !navigator.clipboard?.writeText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(plaintext);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  scopesText(token: PersonalAccessTokenResponseDto): string {
    return token.scopes.join('\n');
  }

  scopeCount(token: PersonalAccessTokenResponseDto): number {
    return token.scopes.length;
  }

  rowKey(token: PersonalAccessTokenResponseDto): string {
    return token.id;
  }

  onTokenAction(token: PersonalAccessTokenResponseDto, action: string): void {
    switch (action) {
      case 'edit':
        this.onEditToken(token);
        break;
      case 'copy-id':
        fpcCopyText(token.id);
        break;
      case 'revoke':
        this.onRevokeToken(token);
        break;
    }
  }

  /** Bulk Revoke: one revoke call per selected token (the server checks each), per-token result. */
  async onConfirmBulkRevoke(): Promise<void> {
    this.bulkRevokeOpen.set(false);
    const tokens = this.selectedTokens();

    if (tokens.length === 0) {
      return;
    }

    this.bulkBusy.set(true);
    this.bulkResult.set(null);

    try {
      const result = await fpcRunBulk(tokens, (token) =>
        firstValueFrom(this.authService.revokePersonalAccessToken(token.id)),
      );

      this.bulkResult.set(sharedBulkSummary(result, (token) => token.name));
      this.selectedTokenIds.set(result.failed.concat(result.denied).map((token) => token.id));
      this.facade.load();
    } finally {
      this.bulkBusy.set(false);
    }
  }
}
