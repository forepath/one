import { inject, Injectable, type OnDestroy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CONSOLE_FRAME_HOST } from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { ActionCenterFacade } from '@forepath/shared/frontend/data-access-action-center';
import { NotificationCenterFacade } from '@forepath/shared/frontend/data-access-notification-center';
import { AdminUpdatesFacade } from '@forepath/shared/frontend/data-access-updates';
import { combineLatest, distinctUntilChanged } from 'rxjs';

/** Loads and connects what the frame shows when somebody signs in, and forgets it when they sign out. */
@Injectable()
export class FrameSessionStore implements OnDestroy {
  private readonly host = inject(CONSOLE_FRAME_HOST);
  private readonly authentication = inject(AuthenticationFacade);
  private readonly actionCenter = inject(ActionCenterFacade);
  private readonly notificationCenter = inject(NotificationCenterFacade);
  private readonly updates = inject(AdminUpdatesFacade);
  private readonly hasPassword = inject(IDENTITY_AUTH_ENVIRONMENT).authentication.type === 'users';
  private readonly isSignedIn$ = this.authentication.isAuthenticated$.pipe(distinctUntilChanged());
  private readonly mayAdministrate$ = this.authentication.canAccessBillingAdministration$.pipe(distinctUntilChanged());

  constructor() {
    this.authentication.checkAuthentication();
    this.isSignedIn$.pipe(takeUntilDestroyed()).subscribe((isSignedIn) => this.changeSession(isSignedIn));
    this.mayAdministrate$.pipe(takeUntilDestroyed()).subscribe((mayAdministrate) => {
      if (mayAdministrate) this.openAdministration();
      else this.actionCenter.disconnect();
    });
    // Reloaded for every account that signs in.
    combineLatest([this.isSignedIn$, this.mayAdministrate$])
      .pipe(takeUntilDestroyed())
      .subscribe(([isSignedIn, mayAdministrate]) => {
        if (isSignedIn && mayAdministrate && this.hasPassword) this.host.loadEmployee();
        else this.host.clearEmployee();
      });
  }

  ngOnDestroy(): void {
    this.host.disconnect();
    this.actionCenter.disconnect();
    this.notificationCenter.disconnect();
  }

  private changeSession(isSignedIn: boolean): void {
    if (isSignedIn) {
      if (this.hasPassword) this.authentication.loadTwoFactorStatus();

      this.host.openSession();
      this.notificationCenter.connect();
    } else {
      this.host.closeSession();
      this.notificationCenter.disconnect();
    }
  }

  private openAdministration(): void {
    this.host.openAdministration();
    this.updates.loadStatus();
    this.actionCenter.connect();
  }
}
