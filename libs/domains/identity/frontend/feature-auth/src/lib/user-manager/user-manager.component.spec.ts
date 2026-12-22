import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import {
  AuthService,
  AuthenticationFacade,
  createUserFailure,
  lockUserFailure,
  lockUserSuccess,
  updateUserSuccess,
  type UserResponseDto,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { StandaloneLoadingService } from '@forepath/shared/frontend/util-loading-indicator';
import { provideMockActions } from '@ngrx/effects/testing';
import { type Action } from '@ngrx/store';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { IdentityUserManagerComponent } from './user-manager.component';

function user(id: string, email: string, overrides: Partial<UserResponseDto> = {}): UserResponseDto {
  return {
    id,
    email,
    role: 'user',
    emailConfirmedAt: '2026-10-01T10:00:00.000Z',
    lockedAt: null,
    totpEnabled: false,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('IdentityUserManagerComponent', () => {
  let fixture: ComponentFixture<IdentityUserManagerComponent>;
  let facade: Record<string, unknown>;
  let authService: {
    listUsers: jest.Mock;
    lockUser: jest.Mock;
    unlockUser: jest.Mock;
    deleteUser: jest.Mock;
    confirmUserEmail: jest.Mock;
  };
  let users: UserResponseDto[];
  let actions$: Subject<Action>;
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock };

  beforeEach(async () => {
    actions$ = new Subject<Action>();
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn() };
    users = [
      user('self', 'admin@example.com', { role: 'admin' }),
      user('u-1', 'ann@example.com'),
      user('u-2', 'bob@example.com'),
      user('u-3', 'cat@example.com', { lockedAt: '2026-10-02T10:00:00.000Z' }),
      user('u-4', 'dan@example.com', { emailConfirmedAt: null }),
    ];
    facade = {
      user$: new BehaviorSubject({ id: 'self', email: 'admin@example.com', role: 'admin' }),
      usersError$: new BehaviorSubject(null),
      usersMutationError$: new BehaviorSubject(null),
      clearError: jest.fn(),
      creatingUser$: new BehaviorSubject(false),
      updatingUser$: new BehaviorSubject(false),
      deletingUser$: new BehaviorSubject(false),
      lockingUser$: new BehaviorSubject(false),
      unlockingUser$: new BehaviorSubject(false),
      confirmingUserEmail$: new BehaviorSubject(false),
      loadUsers: jest.fn(),
      createUser: jest.fn(),
      updateUser: jest.fn(),
      confirmUserEmail: jest.fn(),
    };
    authService = {
      listUsers: jest.fn(() => of(users)),
      lockUser: jest.fn((id: string) =>
        id === 'u-2' ? throwError(() => new HttpErrorResponse({ status: 403 })) : of({}),
      ),
      unlockUser: jest.fn(() => of({})),
      deleteUser: jest.fn(() => of(undefined)),
      confirmUserEmail: jest.fn(() => of({})),
    };

    await TestBed.configureTestingModule({
      imports: [IdentityUserManagerComponent],
      providers: [
        provideMockActions(() => actions$),
        { provide: AuthenticationFacade, useValue: facade },
        { provide: AuthService, useValue: authService },
        { provide: NotifyService, useValue: notify },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        { provide: StandaloneLoadingService, useValue: { setLoading: jest.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(IdentityUserManagerComponent);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;

  it('lists the other users as a table with readable state and role', () => {
    const table = el().querySelector('[data-testid="user-manager-table"]');

    expect(table?.textContent).toContain('ann@example.com');
    expect(table?.textContent).not.toContain('admin@example.com');
    expect(fixture.componentInstance.columns[0].state?.(user('x', 'x@example.com', { lockedAt: 'now' }))?.label).toBe(
      'Locked',
    );
  });

  it('loads one page through the list API (pageSize + 1 rows) instead of the store load-all', () => {
    const component = fixture.componentInstance;

    expect(facade['loadUsers']).not.toHaveBeenCalled();
    expect(authService.listUsers).toHaveBeenLastCalledWith({ limit: 26, offset: 0, search: undefined });
    expect(component.hasNext()).toBe(false);

    authService.listUsers.mockReturnValueOnce(
      of(Array.from({ length: 26 }, (_, index) => user(`p-${index}`, `p${index}@example.com`))),
    );
    component.page.set(2);
    fixture.detectChanges();

    expect(authService.listUsers).toHaveBeenLastCalledWith({ limit: 26, offset: 25, search: undefined });
    expect(component.usersExcludingSelf()).toHaveLength(25);
    expect(component.hasNext()).toBe(true);
  });

  it('leaves the current user out of the page but decides "next page" on the full server page', () => {
    const component = fixture.componentInstance;

    authService.listUsers.mockReturnValueOnce(
      of([
        user('self', 'admin@example.com', { role: 'admin' }),
        ...Array.from({ length: 25 }, (_, index) => user(`p-${index}`, `p${index}@example.com`)),
      ]),
    );
    component.onRefresh();
    fixture.detectChanges();

    // 26 rows came back (one more than the page): 25 shown rows include self, which is filtered out.
    expect(component.usersExcludingSelf()).toHaveLength(24);
    expect(component.usersExcludingSelf().some((row) => row.id === 'self')).toBe(false);
    expect(component.hasNext()).toBe(true);
  });

  it('sends the debounced search term to the API', async () => {
    fixture.componentInstance.searchUserQuery.set('  ann ');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();

    expect(authService.listUsers).toHaveBeenLastCalledWith({ limit: 26, offset: 0, search: 'ann' });
  });

  it('reloads the shown page after a row action and falls back to the previous page when it became empty', () => {
    const component = fixture.componentInstance;

    component.page.set(2);
    fixture.detectChanges();
    authService.listUsers.mockClear();
    authService.listUsers.mockReturnValueOnce(of([])).mockReturnValueOnce(of(users));

    actions$.next(lockUserSuccess({ user: user('u-1', 'ann@example.com', { lockedAt: 'now' }) }));
    fixture.detectChanges();
    fixture.detectChanges();

    expect(authService.listUsers).toHaveBeenNthCalledWith(1, { limit: 26, offset: 25, search: undefined });
    expect(authService.listUsers).toHaveBeenNthCalledWith(2, { limit: 26, offset: 0, search: undefined });
    expect(component.page()).toBe(1);
  });

  it('shows a failed page load as table error', () => {
    authService.listUsers.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'boom' } })),
    );
    fixture.componentInstance.onRefresh();
    fixture.detectChanges();

    expect(fixture.componentInstance.tableError()).toBe('boom');
  });

  it('locks the selected unlocked users one by one and reports per-user results (incl. denied)', async () => {
    const component = fixture.componentInstance;

    component.selectedUserIds.set(['u-1', 'u-2', 'u-3']);
    component.onBulkLock(true);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));

    // u-3 is already locked and is skipped.
    expect(authService.lockUser).toHaveBeenCalledTimes(2);
    expect(notify.result.mock.calls[0][0].message).toContain('1 done');
    expect(notify.result.mock.calls[0][0].message).toContain('1 not allowed');
    expect(component.selectedUserIds()).toEqual(['u-2']);
  });

  it('toasts row action failures and saved users, keeps dialog failures inline', () => {
    const component = fixture.componentInstance;

    actions$.next(lockUserFailure({ error: 'locked out' }));
    expect(notify.error).toHaveBeenCalledWith('locked out');

    component.onAddUser();
    (facade['usersMutationError$'] as BehaviorSubject<string | null>).next('email taken');
    actions$.next(createUserFailure({ error: 'email taken' }));
    fixture.detectChanges();

    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-testid="user-manager-create-error"]')?.textContent).toContain('email taken');

    actions$.next(updateUserSuccess({ user: user('u-1', 'ann@example.com') }));
    expect(notify.success).toHaveBeenCalledWith('User saved.');
    expect(component.tableError()).toBeNull();
  });

  describe('email confirmation', () => {
    it('offers "Confirm email" only for unconfirmed users and dispatches it', () => {
      const component = fixture.componentInstance;
      const unconfirmed = user('u-4', 'dan@example.com', { emailConfirmedAt: null });

      expect(component.userRowMenu(user('u-1', 'ann@example.com')).map((i) => i.id)).not.toContain('confirm-email');
      expect(component.userRowMenu(unconfirmed).map((i) => i.id)).toContain('confirm-email');

      component.onUserAction(unconfirmed, 'confirm-email');

      expect(facade['confirmUserEmail']).toHaveBeenCalledWith('u-4');
    });

    it('bulk-confirms only the unconfirmed selected users', async () => {
      const component = fixture.componentInstance;

      component.selectedUserIds.set(['u-1', 'u-4']);
      component.onBulkConfirmEmail();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));

      expect(authService.confirmUserEmail).toHaveBeenCalledTimes(1);
      expect(authService.confirmUserEmail).toHaveBeenCalledWith('u-4');
    });

    it('creates users with the default confirmation flow unless options change', () => {
      const component = fixture.componentInstance;

      component.onAddUser();
      component.createForm.email = ' new@example.com ';
      component.createForm.password = 'secret-pass';
      component.onSubmitCreateUser();

      expect(facade['createUser']).toHaveBeenLastCalledWith({
        email: 'new@example.com',
        password: 'secret-pass',
        role: 'user',
      });

      component.createForm.sendConfirmationEmail = false;
      component.onSubmitCreateUser();

      expect(facade['createUser']).toHaveBeenLastCalledWith(expect.objectContaining({ sendConfirmationEmail: false }));

      component.createForm.emailConfirmed = true;
      component.onSubmitCreateUser();

      const dto = (facade['createUser'] as jest.Mock).mock.lastCall[0];

      expect(dto.emailConfirmed).toBe(true);
      expect(dto).not.toHaveProperty('sendConfirmationEmail');
    });

    it('shows the create options and hides "send" when the email is pre-confirmed', async () => {
      const component = fixture.componentInstance;

      component.onAddUser();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.querySelector('[data-testid="create-user-email-confirmed"]')).not.toBeNull();
      expect(document.querySelector('[data-testid="create-user-send-confirmation"]')).not.toBeNull();

      component.createForm.emailConfirmed = true;
      fixture.detectChanges();

      expect(document.querySelector('[data-testid="create-user-send-confirmation"]')).toBeNull();
    });

    it('sends edit confirmation options only when the email changes', () => {
      const component = fixture.componentInstance;

      component.onEditUser(user('u-1', 'ann@example.com'));
      component.editForm.emailConfirmed = true;
      component.editForm.email = 'ANN@example.com';
      component.onSubmitEditUser();

      expect((facade['updateUser'] as jest.Mock).mock.lastCall[1]).not.toHaveProperty('emailConfirmed');

      component.editForm.email = 'ann.new@example.com';
      component.onSubmitEditUser();

      expect(facade['updateUser']).toHaveBeenLastCalledWith(
        'u-1',
        expect.objectContaining({ email: 'ann.new@example.com', emailConfirmed: true }),
      );
    });
  });

  describe('as a manager', () => {
    const peerManager = user('m-2', 'max@example.com', { role: 'manager', emailConfirmedAt: null, totpEnabled: true });
    const admin = user('a-1', 'ada@example.com', { role: 'admin' });

    beforeEach(() => {
      (facade['user$'] as BehaviorSubject<unknown>).next({ id: 'self', email: 'mgr@example.com', role: 'manager' });
      users = [
        user('self', 'mgr@example.com', { role: 'manager' }),
        user('u-1', 'ann@example.com'),
        peerManager,
        admin,
      ];
      fixture.componentInstance.onRefresh();
      fixture.detectChanges();
    });

    it('still lists admins and managers', () => {
      const text = el().querySelector('[data-testid="user-manager-table"]')?.textContent ?? '';

      expect(text).toContain('max@example.com');
      expect(text).toContain('ada@example.com');
    });

    it('offers only "copy id" on admin and manager rows and keeps regular users manageable', () => {
      const component = fixture.componentInstance;

      expect(component.userRowMenu(peerManager).map((i) => i.id)).toEqual(['copy-id']);
      expect(component.userRowMenu(admin).map((i) => i.id)).toEqual(['copy-id']);
      expect(component.userRowMenu(user('u-1', 'ann@example.com')).map((i) => i.id)).toEqual(
        expect.arrayContaining(['edit', 'lock', 'delete']),
      );
    });

    it('does not open the editor for admin or manager rows', () => {
      const component = fixture.componentInstance;

      component.onEditUser(admin);

      expect(component.userToEdit).toBeNull();
      expect(component.editUserModalOpen()).toBe(false);
    });

    it('leaves admin and manager rows out of bulk actions', async () => {
      const component = fixture.componentInstance;

      component.selectedUserIds.set(['u-1', 'm-2', 'a-1']);
      component.onBulkConfirmEmail();
      component.onConfirmBulkDelete();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));

      expect(authService.confirmUserEmail).not.toHaveBeenCalled();
      expect(authService.deleteUser).toHaveBeenCalledTimes(1);
      expect(authService.deleteUser).toHaveBeenCalledWith('u-1');
    });

    it('only offers the user role when creating accounts', async () => {
      const component = fixture.componentInstance;

      expect(component.canAssignPrivilegedRoles()).toBe(false);
      component.onAddUser();
      fixture.detectChanges();
      await fixture.whenStable();

      const options = Array.from(document.querySelectorAll('#createUserRole option')).map((o) =>
        o.getAttribute('value'),
      );

      expect(options).toEqual(['user']);
    });
  });

  it('offers admins every role when creating accounts', async () => {
    const component = fixture.componentInstance;

    expect(component.canAssignPrivilegedRoles()).toBe(true);
    component.onAddUser();
    fixture.detectChanges();
    await fixture.whenStable();

    const options = Array.from(document.querySelectorAll('#createUserRole option')).map((o) => o.getAttribute('value'));

    expect(options).toEqual(['user', 'manager', 'admin']);
  });
});
