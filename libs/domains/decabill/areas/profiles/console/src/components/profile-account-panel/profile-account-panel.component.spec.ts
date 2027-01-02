import { TestBed } from '@angular/core/testing';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { of } from 'rxjs';

import { ProfileAccountPanelComponent } from './profile-account-panel.component';

jest.mock('@forepath/identity/frontend', () => ({
  AuthenticationFacade: class {},
  getUserRoleLabel: (role: string) => role,
}));

describe('ProfileAccountPanelComponent', () => {
  const account = {
    userId: 'u1',
    email: 'a@example.com',
    role: 'admin',
    createdAt: '2026-01-01T00:00:00Z',
    activeSessionCount: 2,
    failedSignInCount: 5,
    failedSignInThreshold: 5,
    twoFactorEnabled: false,
  };

  function show(value: object | null): string {
    TestBed.configureTestingModule({
      imports: [ProfileAccountPanelComponent],
      providers: [{ provide: AuthenticationFacade, useValue: { user$: of({ id: 'u1' }) } }],
    });
    const fixture = TestBed.createComponent(ProfileAccountPanelComponent);

    fixture.componentRef.setInput('account', value);
    fixture.detectChanges();

    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows the account and that it is the own one', () => {
    const text = show(account);

    expect(text).toContain('a@example.com');
    expect(text).toContain('Active');
    expect(text).toContain('Not confirmed');
    expect(text).toContain('This is your own account.');
  });

  it('shows that an account of somebody else is locked', () => {
    const text = show({ ...account, userId: 'u2', lockedAt: '2026-02-01T00:00:00Z' });

    expect(text).toContain('Locked');
    expect(text).not.toContain('This is your own account.');
  });

  it('says that the account is gone', () => {
    expect(show(null)).toContain('no longer exists');
  });
});
