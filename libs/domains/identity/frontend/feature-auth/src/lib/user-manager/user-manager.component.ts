import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import {
  AuthService,
  AuthenticationFacade,
  adminClearTotpFailure,
  adminClearTotpSuccess,
  adminClearWebAuthnFailure,
  adminClearWebAuthnSuccess,
  canManageUserAccount,
  confirmUserEmailFailure,
  confirmUserEmailSuccess,
  getUserRoleLabel,
  createUserFailure,
  createUserSuccess,
  deleteUserFailure,
  deleteUserSuccess,
  lockUserFailure,
  lockUserSuccess,
  unlockUserFailure,
  unlockUserSuccess,
  updateUserFailure,
  updateUserSuccess,
  type CreateUserDto,
  type UpdateUserDto,
  type UserResponseDto,
  type UserRole,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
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
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  FPC_DEFAULT_PAGE_SIZE,
  fpcCopyText,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { StandaloneLoadingService } from '@forepath/shared/frontend/util-loading-indicator';
import { Actions, ofType } from '@ngrx/effects';
import { catchError, debounceTime, distinctUntilChanged, firstValueFrom, map, of, switchMap } from 'rxjs';

import {
  SHARED_DL_DELETE,
  SHARED_DL_EDIT,
  SHARED_DL_LOCK,
  SHARED_DL_UNLOCK,
  sharedBulkSummary,
  sharedCopyIdItem,
} from '../data-list';

const SEARCH_DEBOUNCE_MS = 300;

/** Readable message of a failed request (backend message first). */
function requestErrorMessage(error: unknown): string {
  return (
    (error as { error?: { message?: string }; message?: string })?.error?.message ??
    (error as { message?: string })?.message ??
    $localize`:@@featureAppAuthorize-unexpectedError:Something went wrong. Please try again.`
  );
}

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
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './user-manager.component.html',
  styleUrl: './user-manager.component.scss',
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
  private readonly notify = inject(NotifyService);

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
  readonly usersError$ = this.authFacade.usersError$;
  readonly creatingUser$ = this.authFacade.creatingUser$;
  readonly updatingUser$ = this.authFacade.updatingUser$;
  readonly deletingUser$ = this.authFacade.deletingUser$;
  readonly lockingUser$ = this.authFacade.lockingUser$;
  readonly unlockingUser$ = this.authFacade.unlockingUser$;
  readonly confirmingUserEmail$ = this.authFacade.confirmingUserEmail$;

  readonly currentUser = toSignal(this.authFacade.user$, { initialValue: null });

  /**
   * Server paging: one page per request (`limit = pageSize + 1` tells whether a next page exists); the search
   * (email or id) runs on the server, ordered newest first.
   */
  readonly page = signal(1);
  readonly pageSize = signal(FPC_DEFAULT_PAGE_SIZE);
  readonly users = signal<UserResponseDto[]>([]);
  readonly hasNext = signal(false);
  readonly usersLoading = signal(false);
  readonly usersLoadError = signal<string | null>(null);
  private readonly usersReload = signal(0);
  private readonly debouncedSearch = toSignal(
    toObservable(this.searchUserQuery).pipe(
      map((query) => query.trim()),
      debounceTime(SEARCH_DEBOUNCE_MS),
      distinctUntilChanged(),
    ),
    { initialValue: '' },
  );
  private readonly usersRequest = computed(() => ({
    search: this.debouncedSearch(),
    page: this.page(),
    pageSize: this.pageSize(),
    reload: this.usersReload(),
  }));
  private readonly usersRequest$ = toObservable(this.usersRequest);

  /**
   * The loaded page without the current user (anti-lockout). The current user still counts on the server, so the
   * page that contains it shows one row less; the following pages stay consistent.
   */
  readonly usersExcludingSelf = computed(() => {
    const all = this.users();
    const self = this.currentUser();

    if (!self?.id) return all;

    return all.filter((u) => u.id !== self.id);
  });
  /** Failure of the last user mutation: inline in the open dialog that started it, otherwise a toast. */
  readonly usersMutationError = toSignal(this.authFacade.usersMutationError$, { initialValue: null as string | null });
  /** Page load error only; failed mutations are toasts or stay inline in their open dialog. */
  readonly tableError = computed(() => this.usersLoadError());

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

  readonly selectedUsers = computed(() => {
    const ids = new Set(this.selectedUserIds());

    return this.usersExcludingSelf().filter((user) => ids.has(user.id) && this.canManage(user));
  });

  /** Not sortable: the server orders the pages (newest first), sorting one page would mislead. */
  readonly columns: FpcTableColumn<UserResponseDto>[] = [
    {
      id: 'state',
      sortable: false,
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
      sortable: false,
      label: $localize`:@@featureUserManager-emailLabel:Email`,
      value: (user) => user.email,
      required: true,
      priority: 1,
    },
    {
      id: 'role',
      sortable: false,
      label: $localize`:@@featureUserManager-colRole:Role`,
      value: (user) => getUserRoleLabel(user.role),
      priority: 1,
    },
    {
      id: 'authenticator',
      sortable: false,
      label: $localize`:@@featureUserManager-totpEnabled:Authenticator`,
      priority: 2,
      width: '7rem',
      // Mostly empty (AG-17): hidden by default, still available in the column chooser.
      hidden: true,
    },
    {
      id: 'created',
      sortable: false,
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
    // One users page per request (search, page, page size, reload); a newer request cancels the older one.
    this.usersRequest$
      .pipe(
        switchMap(({ search, page, pageSize }) => {
          this.usersLoading.set(true);
          this.usersLoadError.set(null);

          return this.authService
            .listUsers({ limit: pageSize + 1, offset: (page - 1) * pageSize, search: search || undefined })
            .pipe(
              map((rows) => ({ rows, page, pageSize })),
              catchError((error: unknown) => {
                this.usersLoadError.set(requestErrorMessage(error));

                return of(null);
              }),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.usersLoading.set(false);

        if (!result) {
          return;
        }

        // The last rows of a later page were removed: show the previous page.
        if (result.rows.length === 0 && result.page > 1) {
          this.page.set(result.page - 1);

          return;
        }

        this.users.set(result.rows.slice(0, result.pageSize));
        this.hasNext.set(result.rows.length > result.pageSize);
      });

    // Single-user mutations through the store (row menu): reload the shown page.
    this.actions$
      .pipe(
        ofType(deleteUserSuccess, lockUserSuccess, unlockUserSuccess, confirmUserEmailSuccess),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.reloadUsers());

    // Clear standalone loading overlay when user manager is shown (e.g. opened in new window)
    const isStandalone = !!this.route.snapshot.queryParams['standalone'];

    if (isStandalone) {
      this.standaloneLoadingService.setLoading(false);
    }

    this.actions$
      .pipe(ofType(createUserSuccess, updateUserSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe((action) => {
        this.createUserModalOpen.set(false);
        this.editUserModalOpen.set(false);
        this.userToEdit = null;
        this.reloadUsers();
        this.notify.success(
          action.type === createUserSuccess.type
            ? $localize`:@@featureUserManager-userCreated:User created.`
            : $localize`:@@featureUserManager-userSaved:User saved.`,
        );
      });

    this.actions$
      .pipe(ofType(deleteUserSuccess), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.notify.success($localize`:@@featureUserManager-userDeleted:User deleted.`));

    // Failures of an open dialog (create, edit, remove authenticator / security keys) stay inline there.
    this.actions$
      .pipe(
        ofType(
          createUserFailure,
          updateUserFailure,
          deleteUserFailure,
          lockUserFailure,
          unlockUserFailure,
          confirmUserEmailFailure,
          adminClearTotpFailure,
          adminClearWebAuthnFailure,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ error }) => {
        if (!this.mutationDialogOpen()) {
          this.notify.error(error);
        }
      });

    this.actions$.pipe(ofType(adminClearTotpSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.clearTotpModalOpen.set(false);
      this.userToClearTotp = null;
      this.reloadUsers();
    });

    this.actions$.pipe(ofType(adminClearWebAuthnSuccess), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.clearWebAuthnModalOpen.set(false);
      this.userToClearWebAuthn = null;
      this.reloadUsers();
    });
  }

  /** A dialog that shows a failed mutation inline is open. */
  private mutationDialogOpen(): boolean {
    return (
      this.createUserModalOpen() ||
      this.editUserModalOpen() ||
      this.clearTotpModalOpen() ||
      this.clearWebAuthnModalOpen()
    );
  }

  /** Reloads the shown page of users (table toolbar refresh). */
  onRefresh(): void {
    this.reloadUsers();
  }

  private reloadUsers(): void {
    this.usersReload.update((count) => count + 1);
  }

  onAddUser(): void {
    this.createForm = { email: '', password: '', role: 'user', emailConfirmed: false, sendConfirmationEmail: true };
    this.authFacade.clearError();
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
    this.authFacade.clearError();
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
    this.authFacade.clearError();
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
    this.authFacade.clearError();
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

    try {
      const result = await fpcRunBulk(users, run);

      this.notify.result(sharedBulkSummary(result, (user) => user.email));
      this.selectedUserIds.set(result.failed.concat(result.denied).map((user) => user.id));
      this.reloadUsers();
    } finally {
      this.bulkBusy.set(false);
    }
  }
}
