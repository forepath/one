import { NavigationEnd, NavigationStart } from '@angular/router';
import { createMockIdentityAuthEnvironment } from '@forepath/identity/frontend';
import { of } from 'rxjs';

import { loginSuccess } from './authentication.actions';
import { backupCodesSetupRedirect$ } from './authentication.effects';

describe('backupCodesSetupRedirect$', () => {
  const environment = createMockIdentityAuthEnvironment({ authentication: { type: 'users' } });

  function run(
    status: Record<string, unknown>,
    url = '/invoices',
    type: 'users' | 'oidc' = 'users',
    { requested, running }: { requested?: string; running?: string } = {},
  ) {
    const router = {
      url,
      currentNavigation: () => (running ? { extractedUrl: { toString: () => running } } : null),
      events: of(...(requested ? [new NavigationStart(1, requested)] : []), new NavigationEnd(1, url, url)),
      navigate: jest.fn().mockResolvedValue(true),
    };
    const authService = { getTwoFactorStatus: jest.fn().mockReturnValue(of(status)) };

    backupCodesSetupRedirect$(
      of(loginSuccess({ authenticationType: type })) as never,
      router as never,
      environment as never,
      authService as never,
    ).subscribe();

    return { router, authService };
  }

  it('opens the backup codes page once codes are required, keeping the target page', () => {
    const { router } = run({ backupCodesSetupRequired: true });

    expect(router.navigate).toHaveBeenCalledWith(['/backup-codes'], { queryParams: { returnUrl: '/invoices' } });
  });

  it('does nothing when codes exist or 2FA is not enforced', () => {
    expect(run({ backupCodesSetupRequired: false }).router.navigate).not.toHaveBeenCalled();
  });

  it('drops auth pages as return target and ignores other sign-in kinds', () => {
    expect(run({ backupCodesSetupRequired: true }, '/login-2fa?email=x').router.navigate).toHaveBeenCalledWith(
      ['/backup-codes'],
      { queryParams: {} },
    );
    expect(
      run({ backupCodesSetupRequired: true }, '/invoices', 'oidc').authService.getTwoFactorStatus,
    ).not.toHaveBeenCalled();
  });

  it('returns to the address as requested, although the page has dropped its one-time parameters', () => {
    const requested = '/subscriptions?order=true&plan=p1&addons=a1';
    const expected = [['/backup-codes'], { queryParams: { returnUrl: requested } }];
    const status = { backupCodesSetupRequired: true };

    expect(run(status, '/subscriptions?plan=p1', 'users', { requested }).router.navigate).toHaveBeenCalledWith(
      ...expected,
    );
    // The navigation had already started when the login succeeded.
    expect(
      run(status, '/subscriptions?plan=p1', 'users', { running: requested, requested: '/subscriptions?plan=p1' }).router
        .navigate,
    ).toHaveBeenCalledWith(...expected);
  });
});
