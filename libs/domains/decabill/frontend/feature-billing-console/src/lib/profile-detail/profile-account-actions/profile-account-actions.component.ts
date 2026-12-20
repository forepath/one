import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { AccountSecuritySummary, ProfileKind } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  AuthService,
  AuthenticationFacade,
  IDENTITY_AUTH_ENVIRONMENT,
  getUserRoleLabel,
  type UserRole,
} from '@forepath/identity/frontend';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

export type ProfileAccountAction =
  | 'lock'
  | 'unlock'
  | 'revoke-sessions'
  | 'reset-totp'
  | 'reset-webauthn'
  | 'confirm-email'
  | 'change-role'
  | 'delete-account';

type AccountRole = UserRole;

/** Message of an HTTP error (`{ message }` body, string or array) or a generic fallback. */
export function profileActionErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: { message?: unknown } } | null)?.error;
  const message = body?.message;

  if (Array.isArray(message)) return message.join(', ');

  return typeof message === 'string' && message.trim() ? message : fallback;
}

/**
 * Icon-only account actions for the account panel's header (`fpcPanelActions`): the user-management actions of the
 * identity API (same role rules as the user manager: managers only act on regular
 * users, nobody acts on the own account). Every action is confirmed first.
 */
@Component({
  selector: 'framework-profile-account-actions',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-account-actions.component.html',
  host: { class: 'd-inline-flex align-items-center gap-1' },
})
export class ProfileAccountActionsComponent {
  private readonly authService = inject(AuthService);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly authEnvironment = inject(IDENTITY_AUTH_ENVIRONMENT);

  readonly account = input<AccountSecuritySummary | null>(null);
  readonly kind = input.required<ProfileKind>();
  /** Any account change (reload the overview). */
  readonly changed = output<ProfileAccountAction>();
  readonly accountDeleted = output<void>();
  /** Success message of the last action (shown by the account panel). */
  readonly notified = output<string>();
  /** Error message of the last action (shown by the account panel). */
  readonly failed = output<string>();

  private readonly currentUser = toSignal(this.authFacade.user$, { initialValue: null });
  readonly usersAuth = this.authEnvironment.authentication.type === 'users';

  readonly pendingAction = signal<ProfileAccountAction | null>(null);
  readonly busy = signal(false);
  readonly selectedRole = signal<AccountRole>('user');

  readonly isSelf = computed(() => !!this.account() && this.currentUser()?.id === this.account()?.userId);
  /** Same rule as the identity API: admins manage every account, managers regular users only, never the own one. */
  readonly canManage = computed(() => {
    const account = this.account();
    const role = this.currentUser()?.role;

    if (!this.usersAuth || !account || this.isSelf()) return false;

    return role === 'admin' || (role === 'manager' && account.role === 'user');
  });
  readonly canChangeRole = computed(() => this.canManage() && this.currentUser()?.role === 'admin');
  readonly roles: readonly AccountRole[] = ['user', 'manager', 'admin'];

  readonly confirmTitle = computed(() => {
    switch (this.pendingAction()) {
      case 'lock':
        return $localize`:@@featureProfileAccount-lockTitle:Lock account?`;
      case 'unlock':
        return $localize`:@@featureProfileAccount-unlockTitle:Unlock account?`;
      case 'revoke-sessions':
        return $localize`:@@featureProfileAccount-revokeTitle:Sign out everywhere?`;
      case 'reset-totp':
        return $localize`:@@featureProfileAccount-resetTotpTitle:Reset authenticator app?`;
      case 'reset-webauthn':
        return $localize`:@@featureProfileAccount-resetWebauthnTitle:Remove security keys?`;
      case 'confirm-email':
        return $localize`:@@featureProfileAccount-confirmEmailTitle:Confirm email address?`;
      case 'change-role':
        return $localize`:@@featureProfileAccount-changeRoleTitle:Change role?`;
      case 'delete-account':
        return $localize`:@@featureProfileAccount-deleteTitle:Delete account?`;
      default:
        return '';
    }
  });

  readonly confirmMessage = computed(() => {
    switch (this.pendingAction()) {
      case 'lock':
        return $localize`:@@featureProfileAccount-lockMessage:The account can no longer sign in. All sessions, app sessions and personal access tokens are ended immediately.`;
      case 'unlock':
        return $localize`:@@featureProfileAccount-unlockMessage:The account can sign in again. Ended sessions and revoked tokens stay ended.`;
      case 'revoke-sessions':
        return $localize`:@@featureProfileAccount-revokeMessage:All sessions and app sessions of the account are ended; it has to sign in again. Personal access tokens stay valid.`;
      case 'reset-totp':
        return $localize`:@@featureProfileAccount-resetTotpMessage:The authenticator app is removed from the account and its sessions are ended. It can set up a new one after signing in.`;
      case 'reset-webauthn':
        return $localize`:@@featureProfileAccount-resetWebauthnMessage:All security keys and passkeys are removed from the account and its sessions are ended.`;
      case 'confirm-email':
        return $localize`:@@featureProfileAccount-confirmEmailMessage:The email address is marked as confirmed without a confirmation code.`;
      case 'change-role':
        return $localize`:@@featureProfileAccount-changeRoleMessage:The role decides what the account can see and do. Its sessions are ended so the new role applies at the next sign-in.`;
      case 'delete-account':
        return $localize`:@@featureProfileAccount-deleteMessage:The account is deleted and can no longer sign in. Accounts with invoices or subscriptions cannot be deleted. The profile itself is kept.`;
      default:
        return '';
    }
  });

  /** Extra warning of a role change for this profile kind. */
  readonly roleWarning = computed(() => {
    const role = this.selectedRole();

    if (this.kind() === 'employee' && role === 'user') {
      return $localize`:@@featureProfileAccount-roleWarningEmployee:Employee profiles only apply to administrators and managers. The profile is kept and shown as a former employee.`;
    }

    if (this.kind() === 'customer' && role !== 'user') {
      return $localize`:@@featureProfileAccount-roleWarningCustomer:A staff account can see the administration. From then on only administrators can manage this account.`;
    }

    return null;
  });

  readonly danger = computed(() => {
    const action = this.pendingAction();

    return action === 'delete-account' || action === 'change-role';
  });

  readonly roleLabel = getUserRoleLabel;
  /** Titles / aria labels of the icon-only header buttons. */
  readonly labels = {
    lock: $localize`:@@featureProfileAccount-lock:Lock`,
    unlock: $localize`:@@featureProfileAccount-unlock:Unlock`,
    revoke: $localize`:@@featureProfileAccount-revoke:Sign out everywhere`,
    resetTotp: $localize`:@@featureProfileAccount-resetTotp:Reset authenticator`,
    resetWebauthn: $localize`:@@featureProfileAccount-resetWebauthn:Remove security keys`,
    confirmEmail: $localize`:@@featureProfileAccount-confirmEmail:Confirm email`,
    changeRole: $localize`:@@featureProfileAccount-changeRole:Change role`,
    delete: $localize`:@@featureProfileAccount-deleteAccount:Delete`,
  };

  ask(action: ProfileAccountAction): void {
    if (action === 'change-role') {
      this.selectedRole.set((this.account()?.role as AccountRole) ?? 'user');
    }

    this.pendingAction.set(action);
  }

  onConfirmOpenChange(open: boolean): void {
    if (!open && !this.busy()) this.pendingAction.set(null);
  }

  confirm(): void {
    const account = this.account();
    const action = this.pendingAction();

    if (!account || !action || this.busy()) return;

    if (action === 'change-role' && this.selectedRole() === account.role) {
      this.pendingAction.set(null);

      return;
    }

    this.busy.set(true);
    this.request(action, account.userId).subscribe({
      next: () => {
        this.busy.set(false);
        this.pendingAction.set(null);
        this.notified.emit(this.successMessage(action));

        if (action === 'delete-account') {
          this.accountDeleted.emit();
        } else {
          this.changed.emit(action);
        }
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.pendingAction.set(null);
        this.failed.emit(
          profileActionErrorMessage(
            error,
            $localize`:@@featureProfileAccount-failed:The action could not be completed.`,
          ),
        );
      },
    });
  }

  private request(action: ProfileAccountAction, userId: string): Observable<unknown> {
    switch (action) {
      case 'lock':
        return this.authService.lockUser(userId);
      case 'unlock':
        return this.authService.unlockUser(userId);
      case 'revoke-sessions':
        return this.authService.revokeUserSessions(userId);
      case 'reset-totp':
        return this.authService.adminClearUserTotp(userId);
      case 'reset-webauthn':
        return this.authService.adminClearUserWebAuthn(userId);
      case 'confirm-email':
        return this.authService.confirmUserEmail(userId);
      case 'change-role':
        return this.authService.updateUser(userId, { role: this.selectedRole() });
      case 'delete-account':
        return this.authService.deleteUser(userId);
    }
  }

  private successMessage(action: ProfileAccountAction): string {
    switch (action) {
      case 'lock':
        return $localize`:@@featureProfileAccount-locked:The account was locked.`;
      case 'unlock':
        return $localize`:@@featureProfileAccount-unlocked:The account was unlocked.`;
      case 'revoke-sessions':
        return $localize`:@@featureProfileAccount-revoked:All sessions were ended.`;
      case 'reset-totp':
      case 'reset-webauthn':
        return $localize`:@@featureProfileAccount-secondFactorReset:The second factor was reset.`;
      case 'confirm-email':
        return $localize`:@@featureProfileAccount-emailConfirmedDone:The email address was confirmed.`;
      case 'change-role':
        return $localize`:@@featureProfileAccount-roleChanged:The role was changed.`;
      case 'delete-account':
        return $localize`:@@featureProfileAccount-deleted:The account was deleted.`;
    }
  }
}
