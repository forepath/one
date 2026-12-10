import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import {
  AuthService,
  AuthenticationFacade,
  adminClearTotpSuccess,
  adminClearWebAuthnSuccess,
  canManageUserAccount,
  getUserRoleLabel,
  createUserSuccess,
  updateUserSuccess,
  type CreateUserDto,
  type UpdateUserDto,
  type UserResponseDto,
  type UserRole,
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
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  fpcCopyText,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { StandaloneLoadingService } from '@forepath/shared/frontend/util-loading-indicator';
import { Actions, ofType } from '@ngrx/effects';
import { firstValueFrom } from 'rxjs';
import { combineLatestWith, map } from 'rxjs/operators';

import {
  SHARED_DL_DELETE,
  SHARED_DL_EDIT,
  SHARED_DL_LOCK,
  SHARED_DL_UNLOCK,
  sharedBulkSummary,
  sharedCopyIdItem,
} from '../data-list';

@Component({
  selector: 'identity-auth-user-manager',
  imports: [
    CommonModule,
    FpcDatePipe,
    FormsModule,
    RouterModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './user-manager.component.html',
  styleUrls: ['./user-manager.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class IdentityUserManagerComponent implements OnInit {
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly authService = inject(AuthService);
  private readonly actions$ = inject(Actions);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly standaloneLoadingService = inject(StandaloneLoadingService);

  readonly createUserModalOpen = signal(false);
  readonly editUserModalOpen = signal(false);
  readonly deleteUserModalOpen = signal(false);
  readonly clearTotpModalOpen = signal(false);

  /** Modal footer Cancel (3.38 R14: [Cancel `dark`, Primary]); the shared identity unit exists in every console. */

  readonly pageTitle = $localize`:@@featureUserManager-title:User management`;
  readonly addUserTitle = $localize`:@@featureUserManager-addUserTitle:Add user`;
  readonly searchUsersPlaceholder = $localize`:@@featureUserManager-searchUsersPlaceholder:Search users`;
  readonly noOtherUsersMessage = $localize`:@@featureUserManager-noOtherUsers:No other users yet`;

  readonly searchUserQuery = signal<string>('');
  readonly searchUserQuery$ = toObservable(this.searchUserQuery);
  readonly users$ = this.authFacade.users$.pipe(
    combineLatestWith(this.searchUserQuery$),
    map(([users, searchQuery]) => {
      if (!searchQuery) {
        return users;
      }

      const needle = searchQuery.trim().toLowerCase();

      return users.filter((user) => `${user.email} ${getUserRoleLabel(user.role)}`.toLowerCase().includes(needle));
    }),
  );
  readonly usersLoading$ = this.authFacade.usersLoading$;
  readonly usersError$ = this.authFacade.usersError$;
  readonly creatingUser$ = this.authFacade.creatingUser$;
  readonly updatingUser$ = this.authFacade.updatingUser$;
  readonly deletingUser$ = this.authFacade.deletingUser$;
  readonly lockingUser$ = this.authFacade.lockingUser$;
  readonly unlockingUser$ = this.authFacade.unlockingUser$;
  readonly confirmingUserEmail$ = this.authFacade.confirmingUserEmail$;

  readonly users = toSignal(this.users$, { initialValue: [] as UserResponseDto[] });
  readonly currentUser = toSignal(this.authFacade.user$, { initialValue: null });
  /** Users list excluding the current user (anti-lockout) */
  readonly usersExcludingSelf = computed(() => {
    const all = this.users();
    const self = this.currentUser();

    if (!self?.id) return all;

    return all.filter((u) => u.id !== self.id);
  });
  readonly usersError = toSignal(this.usersError$, { initialValue: null as string | null });

  /** Admins may grant every role; managers only `user` (the API enforces the same rule). */
  readonly canAssignPrivilegedRoles = computed(() => this.currentUser()?.role === 'admin');

  /** Managers may only manage regular users; admin / manager rows are read-only for them. */
  canManage(user: UserResponseDto): boolean {
    return canManageUserAccount(this.currentUser()?.role, user.role);
  }

  // Table (3.38: State column, ⋮ row actions, bulk Lock / Unlock / Delete via the single-user endpoints)
  readonly lockLabel = $localize`:@@featureUserManager-lockUserButtonTitle:Lock user`;
  readonly unlockLabel = $localize`:@@featureUserManager-unlockUserButtonTitle:Unlock user`;
  readonly deleteLabel = SHARED_DL_DELETE;
  readonly confirmEmailLabel = $localize`:@@featureUserManager-confirmEmail:Confirm email`;
  readonly authenticatorLabel = $localize`:@@featureUserManager-totpEnabled:Authenticator`;
  readonly securityKeyLabel = $localize`:@@featureUserManager-webauthnEnabled:Security key`;
  readonly removeAuthenticatorLabel = $localize`:@@featureUserManager-clearTotpModalTitle:Remove authenticator`;
  readonly removeSecurityKeysLabel = $localize`:@@featureUserManager-clearWebauthnModalTitle:Remove security keys`;

  readonly selectedUserIds = signal<readonly string[]>([]);
  readonly bulkBusy = signal(false);
  readonly bulkDeleteOpen = signal(false);
  readonly bulkResult = signal<{ tone: 'success' | 'warning' | 'danger'; message: string } | null>(null);

  readonly selectedUsers = computed(() => {
    const ids = new Set(this.selectedUserIds());

    return this.usersExcludingSelf().filter((user) => ids.has(user.id) && this.canManage(user));
  });

  readonly columns: FpcTableColumn<UserResponseDto>[] = [
    {
      id: 'state',
      label: $localize`:@@featureUserManager-colState:State`,
      type: 'state',
      state: (user) =>
        user.lockedAt
          ? { label: $localize`:@@featureUserManager-locked:Locked`, tone: 'danger', icon: 'lock-fill' }
          : !user.emailConfirmedAt
            ? {
                label: $localize`:@@featureUserManager-stateUnconfirmed:Email not confirmed`,
                tone: 'warning',
                icon: 'envelope-exclamation',
              }
            : { label: $localize`:@@featureUserManager-unlocked:Active`, tone: 'success', icon: 'person-check' },
    },
    {
      id: 'name',
      label: $localize`:@@featureUserManager-emailLabel:Email`,
      value: (user) => user.email,
      required: true,
      priority: 1,
    },
    {
      id: 'role',
      label: $localize`:@@featureUserManager-colRole:Role`,
      value: (user) => getUserRoleLabel(user.role),
      priority: 1,
    },
    {
      id: 'authenticator',
      label: $localize`:@@featureUserManager-totpEnabled:Authenticator`,
      priority: 2,
      width: '7rem',
      // Mostly empty (AG-17): hidden by default, still available in the column chooser.
      hidden: true,
    },
    {
      id: 'created',
      label: $localize`:@@featureUserManager-colCreated:Created`,
      value: (user) => user.createdAt,
      priority: 2,
    },
  ];

  readonly userRowMenu = (user: UserResponseDto): FpcMenuItem[] => {
    if (!this.canManage(user)) {
      return [sharedCopyIdItem()];
    }

    const items: FpcMenuItem[] = [
      { id: 'edit', label: SHARED_DL_EDIT, icon: 'pencil' },
      user.lockedAt
        ? { id: 'unlock', label: SHARED_DL_UNLOCK, icon: 'unlock' }
        : { id: 'lock', label: SHARED_DL_LOCK, icon: 'lock' },
    ];

    if (!user.emailConfirmedAt) {
      items.push({ id: 'confirm-email', label: this.confirmEmailLabel, icon: 'envelope-check' });
    }

    if (user.totpEnabled) {
      items.push({ id: 'clear-totp', label: this.removeAuthenticatorLabel, icon: 'shield-x' });
    }

    if (user.webauthnEnabled) {
      items.push({ id: 'clear-webauthn', label: this.removeSecurityKeysLabel, icon: 'fingerprint' });
    }

    items.push(sharedCopyIdItem(), {
      id: 'delete',
      label: this.deleteLabel,
      icon: 'trash',
      danger: true,
      dividerBefore: true,
    });

    return items;
  };

  createForm = {
    email: '',
    password: '',
    role: 'user' as UserRole,
    emailConfirmed: false,
    sendConfirmationEmail: true,
  };

  editForm = {
    email: '',
    password: '',
    role: 'user' as UserRole,
    emailConfirmed: false,
    sendConfirmationEmail: true,
  };

  userToEdit: UserResponseDto | null = null;
  userToDelete: UserResponseDto | null = null;
  userToClearTotp: UserResponseDto | null = null;
  userToClearWebAuthn: UserResponseDto | null = null;
  readonly clearWebAuthnModalOpen = signal(false);

  ngOnInit(): void {
    this.authFacade.loadUsers();

    // Clear standalone loading overlay when user manager is shown (e.g. opened in new window)
    const isStandalone = !!this.route.snapshot.queryParams['standalone'];

    if (isStandalone) {
      this.standaloneLoadingService.setLoading(false);
    }

    this.actions$
      .pipe(ofType(createUserSuccess, updateUserSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.createUserModalOpen.set(false);
        this.editUserModalOpen.set(false);
        this.userToEdit = null;
        this.authFacade.loadUsers();
      });

    this.actions$.pipe(ofType(adminClearTotpSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.clearTotpModalOpen.set(false);
      this.userToClearTotp = null;
      this.authFacade.loadUsers();
    });

    this.actions$.pipe(ofType(adminClearWebAuthnSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.clearWebAuthnModalOpen.set(false);
      this.userToClearWebAuthn = null;
      this.authFacade.loadUsers();
    });
  }

  /** Reloads the users (table toolbar refresh). */
  onRefresh(): void {
    this.authFacade.loadUsers();
  }

  onAddUser(): void {
    this.createForm = { email: '', password: '', role: 'user', emailConfirmed: false, sendConfirmationEmail: true };
    this.createUserModalOpen.set(true);
  }

  onSubmitCreateUser(): void {
    const dto: CreateUserDto = {
      email: this.createForm.email.trim(),
      password: this.createForm.password,
      role: this.createForm.role,
    };

    // Only send the confirmation options when they differ from the server defaults.
    if (this.createForm.emailConfirmed) {
      dto.emailConfirmed = true;
    } else if (!this.createForm.sendConfirmationEmail) {
      dto.sendConfirmationEmail = false;
    }

    this.authFacade.createUser(dto);
  }

  onEditUser(user: UserResponseDto): void {
    if (!this.canManage(user)) {
      return;
    }

    this.userToEdit = user;
    this.editForm = {
      email: user.email,
      password: '',
      role: user.role,
      emailConfirmed: false,
      sendConfirmationEmail: true,
    };
    this.editUserModalOpen.set(true);
  }

  onSubmitEditUser(): void {
    if (!this.userToEdit) return;

    const dto: UpdateUserDto = {
      email: this.editForm.email.trim(),
      role: this.editForm.role,
    };

    if (this.editForm.password.trim()) {
      dto.password = this.editForm.password;
    }

    if (this.editEmailChanged()) {
      if (this.editForm.emailConfirmed) {
        dto.emailConfirmed = true;
      } else if (!this.editForm.sendConfirmationEmail) {
        dto.sendConfirmationEmail = false;
      }
    }

    this.authFacade.updateUser(this.userToEdit.id, dto);
  }

  /** True when the edit form's email differs from the user's current one (the confirmation options apply). */
  editEmailChanged(): boolean {
    return !!this.userToEdit && this.editForm.email.trim().toLowerCase() !== this.userToEdit.email.trim().toLowerCase();
  }

  onConfirmEmail(user: UserResponseDto): void {
    this.authFacade.confirmUserEmail(user.id);
  }

  onDeleteUser(user: UserResponseDto): void {
    this.userToDelete = user;
    this.deleteUserModalOpen.set(true);
  }

  onClearTotp(user: UserResponseDto): void {
    this.userToClearTotp = user;
    this.clearTotpModalOpen.set(true);
  }

  onLockUser(user: UserResponseDto): void {
    this.authFacade.lockUser(user.id);
  }

  onUnlockUser(user: UserResponseDto): void {
    this.authFacade.unlockUser(user.id);
  }

  confirmDeleteUser(): void {
    if (this.userToDelete) {
      this.authFacade.deleteUser(this.userToDelete.id);
      this.deleteUserModalOpen.set(false);
      this.userToDelete = null;
      this.authFacade.loadUsers();
    }
  }

  cancelCreateUser(): void {
    this.createUserModalOpen.set(false);
  }

  cancelEditUser(): void {
    this.editUserModalOpen.set(false);
    this.userToEdit = null;
  }

  cancelDeleteUser(): void {
    this.deleteUserModalOpen.set(false);
    this.userToDelete = null;
  }

  confirmClearTotp(): void {
    if (this.userToClearTotp) {
      this.authFacade.adminClearTotp(this.userToClearTotp.id);
    }
  }

  cancelClearTotp(): void {
    this.clearTotpModalOpen.set(false);
    this.userToClearTotp = null;
  }

  onClearWebAuthn(user: UserResponseDto): void {
    this.userToClearWebAuthn = user;
    this.clearWebAuthnModalOpen.set(true);
  }

  confirmClearWebAuthn(): void {
    if (this.userToClearWebAuthn) {
      this.authFacade.adminClearWebAuthn(this.userToClearWebAuthn.id);
    }
  }

  cancelClearWebAuthn(): void {
    this.clearWebAuthnModalOpen.set(false);
    this.userToClearWebAuthn = null;
  }

  onUserAction(user: UserResponseDto, action: string): void {
    switch (action) {
      case 'edit':
        this.onEditUser(user);
        break;
      case 'lock':
        this.onLockUser(user);
        break;
      case 'unlock':
        this.onUnlockUser(user);
        break;
      case 'confirm-email':
        this.onConfirmEmail(user);
        break;
      case 'clear-totp':
        this.onClearTotp(user);
        break;
      case 'clear-webauthn':
        this.onClearWebAuthn(user);
        break;
      case 'copy-id':
        fpcCopyText(user.id);
        break;
      case 'delete':
        this.onDeleteUser(user);
        break;
    }
  }

  /** Bulk Lock / Unlock: one call per selected user whose state changes (the server checks each). */
  onBulkLock(lock: boolean): void {
    void this.runBulk(
      this.selectedUsers().filter((user) => !!user.lockedAt !== lock),
      (user) => firstValueFrom(lock ? this.authService.lockUser(user.id) : this.authService.unlockUser(user.id)),
    );
  }

  /** Bulk confirm email: one call per selected user whose email is not confirmed yet. */
  onBulkConfirmEmail(): void {
    void this.runBulk(
      this.selectedUsers().filter((user) => !user.emailConfirmedAt),
      (user) => firstValueFrom(this.authService.confirmUserEmail(user.id)),
    );
  }

  onConfirmBulkDelete(): void {
    this.bulkDeleteOpen.set(false);
    void this.runBulk(this.selectedUsers(), (user) => firstValueFrom(this.authService.deleteUser(user.id)));
  }

  /** Client fan-out over the single-user endpoints (3.38 D8), per-user result; failed / denied stay selected. */
  private async runBulk(users: readonly UserResponseDto[], run: (user: UserResponseDto) => Promise<unknown>) {
    if (users.length === 0) {
      return;
    }

    this.bulkBusy.set(true);
    this.bulkResult.set(null);

    try {
      const result = await fpcRunBulk(users, run);

      this.bulkResult.set(sharedBulkSummary(result, (user) => user.email));
      this.selectedUserIds.set(result.failed.concat(result.denied).map((user) => user.id));
      this.authFacade.loadUsers();
    } finally {
      this.bulkBusy.set(false);
    }
  }
}
