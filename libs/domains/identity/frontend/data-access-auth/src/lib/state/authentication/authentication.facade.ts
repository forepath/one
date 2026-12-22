import { Injectable, inject } from '@angular/core';
import type { WebAuthnAssertion } from '@forepath/identity/frontend';
import { Store } from '@ngrx/store';
import { filter, map, Observable, take } from 'rxjs';

import type { SecondFactorChallenge, SecondFactorProof } from '../../services/second-factor';

import {
  adminClearTotp,
  adminClearWebAuthn,
  addWebAuthnCredential,
  cancelTotpSetup,
  clearWebAuthnChallenge,
  loadWebAuthnCredentials,
  removeWebAuthnCredential,
  renameWebAuthnCredential,
  changePassword,
  checkAuthentication,
  clearError,
  clearSuccessMessage,
  clearTwoFactorMessages,
  confirmEmail,
  confirmTotp,
  createUser,
  deleteUser,
  disableEmail2fa,
  disableTotp,
  enableEmail2fa,
  lockUser,
  loadTwoFactorStatus,
  loadUsers,
  login,
  logout,
  register,
  requestPasswordReset,
  resetPassword,
  setupTotp,
  unlockUser,
  confirmUserEmail,
  updateUser,
} from './authentication.actions';
import {
  selectAuthenticationError,
  selectAuthenticationLoading,
  selectAuthenticationType,
  selectCanAccessUserManager,
  selectChangingPassword,
  selectConfirmingEmail,
  selectCreatingUser,
  selectDeletingUser,
  selectIsAdmin,
  selectIsManager,
  selectCanAccessAdminOnlyAdministration,
  selectIsAuthenticated,
  selectIsNotAuthenticated,
  selectLockingUser,
  selectRegistering,
  selectRequestingPasswordReset,
  selectResettingPassword,
  selectSuccessMessage,
  selectTotpSetup,
  selectTwoFactorError,
  selectTwoFactorLoading,
  selectTwoFactorStatus,
  selectTwoFactorSuccessMessage,
  selectWebAuthnChallenge,
  selectWebAuthnCredentials,
  selectUnlockingUser,
  selectConfirmingUserEmail,
  selectUpdatingUser,
  selectUser,
  selectUsers,
  selectUsersError,
  selectUsersMutationError,
  selectUsersLoading,
} from './authentication.selectors';
import type {
  AuthenticationType,
  CreateUserDto,
  Login2faMethod,
  TotpSetup,
  TwoFactorStatus,
  UpdateUserDto,
  UserResponseDto,
  WebAuthnCredential,
} from './authentication.types';

@Injectable({
  providedIn: 'root',
})
export class AuthenticationFacade {
  private readonly store = inject(Store);

  readonly isAuthenticated$: Observable<boolean> = this.store.select(selectIsAuthenticated);
  readonly isNotAuthenticated$: Observable<boolean> = this.store.select(selectIsNotAuthenticated);
  readonly authenticationType$: Observable<AuthenticationType | null> = this.store.select(selectAuthenticationType);
  readonly user$: Observable<{ id: string; email: string; role: string } | null> = this.store.select(selectUser);
  readonly isAdmin$: Observable<boolean> = this.store.select(selectIsAdmin);
  readonly isManager$: Observable<boolean> = this.store.select(selectIsManager);
  /** Admin or manager (administration UI and user manager). */
  readonly canAccessUserManager$: Observable<boolean> = this.store.select(selectCanAccessUserManager);
  readonly canAccessBillingAdministration$: Observable<boolean> = this.canAccessUserManager$;
  /** Admins only: tenant / system settings and identity apps. */
  readonly canAccessAdminOnlyAdministration$: Observable<boolean> = this.store.select(
    selectCanAccessAdminOnlyAdministration,
  );
  readonly loading$: Observable<boolean> = this.store.select(selectAuthenticationLoading);
  readonly error$: Observable<string | null> = this.store.select(selectAuthenticationError);
  readonly successMessage$: Observable<string | null> = this.store.select(selectSuccessMessage);

  readonly registering$: Observable<boolean> = this.store.select(selectRegistering);
  readonly confirmingEmail$: Observable<boolean> = this.store.select(selectConfirmingEmail);
  readonly requestingPasswordReset$: Observable<boolean> = this.store.select(selectRequestingPasswordReset);
  readonly resettingPassword$: Observable<boolean> = this.store.select(selectResettingPassword);
  readonly changingPassword$: Observable<boolean> = this.store.select(selectChangingPassword);

  readonly users$: Observable<UserResponseDto[]> = this.store.select(selectUsers);
  readonly usersLoading$: Observable<boolean> = this.store.select(selectUsersLoading);
  readonly usersError$: Observable<string | null> = this.store.select(selectUsersError);
  readonly usersMutationError$: Observable<string | null> = this.store.select(selectUsersMutationError);
  readonly creatingUser$: Observable<boolean> = this.store.select(selectCreatingUser);
  readonly updatingUser$: Observable<boolean> = this.store.select(selectUpdatingUser);
  readonly deletingUser$: Observable<boolean> = this.store.select(selectDeletingUser);
  readonly lockingUser$: Observable<boolean> = this.store.select(selectLockingUser);
  readonly unlockingUser$: Observable<boolean> = this.store.select(selectUnlockingUser);
  readonly confirmingUserEmail$: Observable<boolean> = this.store.select(selectConfirmingUserEmail);

  readonly twoFactorStatus$: Observable<TwoFactorStatus | null> = this.store.select(selectTwoFactorStatus);
  readonly twoFactorLoading$: Observable<boolean> = this.store.select(selectTwoFactorLoading);
  readonly twoFactorError$: Observable<string | null> = this.store.select(selectTwoFactorError);
  readonly twoFactorSuccessMessage$: Observable<string | null> = this.store.select(selectTwoFactorSuccessMessage);
  readonly totpSetup$: Observable<TotpSetup | null> = this.store.select(selectTotpSetup);
  readonly webauthnCredentials$: Observable<WebAuthnCredential[]> = this.store.select(selectWebAuthnCredentials);
  readonly webauthnChallenge$: Observable<SecondFactorChallenge | null> = this.store.select(selectWebAuthnChallenge);

  login(apiKey?: string, email?: string, password?: string, code?: string): void {
    this.store.dispatch(login({ apiKey, email, password, code }));
  }

  /** Answers a pending login 2FA challenge (code with its method, or a WebAuthn assertion). */
  loginWithSecondFactor(
    email: string,
    password: string,
    proof: { method?: Login2faMethod; code?: string; webauthn?: WebAuthnAssertion },
  ): void {
    this.store.dispatch(login({ email, password, ...proof }));
  }

  /** mtls: sign in with a PEM certificate file (and the PKCS#8 private key file when it is separate). */
  loginWithCertificate(certificate: Blob, privateKey?: Blob): void {
    this.store.dispatch(login({ certificate, privateKey }));
  }

  logout(invalidateAllSessions = false): void {
    this.store.dispatch(logout({ invalidateAllSessions }));
  }

  /**
   * Dispatches {@link checkAuthentication} and emits once that check has completed (success or failure). Guards that
   * read the role must wait for this: after a hard reload the check refreshes the session over the network (the
   * access token lives in memory only), so the state is not ready after one tick.
   */
  checkAuthenticationCompleted$(): Observable<void> {
    this.checkAuthentication();

    return this.loading$.pipe(
      filter((loading) => !loading),
      take(1),
      map(() => undefined),
    );
  }

  checkAuthentication(): void {
    this.store.dispatch(checkAuthentication());
  }

  register(email: string, password: string): void {
    this.store.dispatch(register({ email, password }));
  }

  confirmEmail(email: string, code: string): void {
    this.store.dispatch(confirmEmail({ email, code }));
  }

  requestPasswordReset(email: string): void {
    this.store.dispatch(requestPasswordReset({ email }));
  }

  resetPassword(email: string, code: string, newPassword: string): void {
    this.store.dispatch(resetPassword({ email, code, newPassword }));
  }

  changePassword(currentPassword: string, newPassword: string, newPasswordConfirmation: string): void {
    this.store.dispatch(
      changePassword({
        currentPassword,
        newPassword,
        newPasswordConfirmation,
      }),
    );
  }

  loadTwoFactorStatus(): void {
    this.store.dispatch(loadTwoFactorStatus());
  }

  enableEmail2fa(code?: string): void {
    this.store.dispatch(enableEmail2fa({ code }));
  }

  disableEmail2fa(currentPassword: string): void {
    this.store.dispatch(disableEmail2fa({ currentPassword }));
  }

  setupTotp(currentPassword: string): void {
    this.store.dispatch(setupTotp({ currentPassword }));
  }

  confirmTotp(code: string): void {
    this.store.dispatch(confirmTotp({ code }));
  }

  disableTotp(code: string, currentPassword: string): void {
    this.store.dispatch(disableTotp({ code, currentPassword }));
  }

  adminClearTotp(userId: string): void {
    this.store.dispatch(adminClearTotp({ userId }));
  }

  loadWebAuthnCredentials(): void {
    this.store.dispatch(loadWebAuthnCredentials());
  }

  addWebAuthnCredential(currentPassword: string, name: string, proof?: SecondFactorProof): void {
    this.store.dispatch(addWebAuthnCredential({ currentPassword, name, proof }));
  }

  renameWebAuthnCredential(id: string, name: string): void {
    this.store.dispatch(renameWebAuthnCredential({ id, name }));
  }

  removeWebAuthnCredential(id: string, currentPassword: string, proof?: SecondFactorProof): void {
    this.store.dispatch(removeWebAuthnCredential({ id, currentPassword, proof }));
  }

  cancelTotpSetup(): void {
    this.store.dispatch(cancelTotpSetup());
  }

  clearWebAuthnChallenge(): void {
    this.store.dispatch(clearWebAuthnChallenge());
  }

  adminClearWebAuthn(userId: string): void {
    this.store.dispatch(adminClearWebAuthn({ userId }));
  }

  clearTwoFactorMessages(): void {
    this.store.dispatch(clearTwoFactorMessages());
  }

  loadUsers(limit?: number, offset?: number): void {
    this.store.dispatch(loadUsers({ limit, offset }));
  }

  createUser(user: CreateUserDto): void {
    this.store.dispatch(createUser({ user }));
  }

  updateUser(id: string, user: UpdateUserDto): void {
    this.store.dispatch(updateUser({ id, user }));
  }

  deleteUser(id: string): void {
    this.store.dispatch(deleteUser({ id }));
  }

  lockUser(id: string): void {
    this.store.dispatch(lockUser({ id }));
  }

  unlockUser(id: string): void {
    this.store.dispatch(unlockUser({ id }));
  }

  confirmUserEmail(id: string): void {
    this.store.dispatch(confirmUserEmail({ id }));
  }

  clearError(): void {
    this.store.dispatch(clearError());
  }

  clearSuccessMessage(): void {
    this.store.dispatch(clearSuccessMessage());
  }
}
