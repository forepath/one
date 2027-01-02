import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  CONSOLE_FRAME_HOST,
  CONSOLE_MODE_HOME,
  type ConsoleMode,
  nextConsoleMode,
  type NavigationViewer,
  type QuickSearchNavEntry,
} from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade, IDENTITY_AUTH_ENVIRONMENT, usesStaticCredential } from '@forepath/identity/frontend';
import { combineLatest, distinctUntilChanged, startWith } from 'rxjs';

import { listAdminNavGroups } from '../../labels/navigation.labels';
import {
  buildAccountEntries,
  buildAdminEntries,
  buildCustomerItems,
  toSearchEntries,
} from '../../utils/sidebar-navigation.utils';
import { FrameUrlStore } from '../console-frame/frame-url.store';

/** Everything that the signed-in person finds in the sidebar, and its mode: customer pages or administration. */
@Injectable()
export class NavigationStore {
  readonly accountLabel = $localize`:@@platform-accountTitle:Account`;

  private readonly host = inject(CONSOLE_FRAME_HOST);
  private readonly authentication = inject(AuthenticationFacade);
  private readonly router = inject(Router);
  private readonly location = inject(FrameUrlStore);
  private readonly signInType = inject(IDENTITY_AUTH_ENVIRONMENT).authentication.type;
  private readonly parts = this.host.listNavigation();
  private readonly groups = listAdminNavGroups();
  private readonly modulesLabel = $localize`:@@platform-modules:Modules`;
  private readonly currentMode = signal<ConsoleMode>('user');

  /** Administrators and managers. */
  readonly mayAdministrate = toSignal(this.authentication.canAccessBillingAdministration$, { initialValue: false });
  readonly isFullAdmin = toSignal(this.authentication.canAccessAdminOnlyAdministration$, { initialValue: false });
  readonly mode = this.currentMode.asReadonly();
  /** The logo leads there. */
  readonly home = computed(() => CONSOLE_MODE_HOME[this.mode()]);

  private readonly viewer = computed<NavigationViewer>(() => ({
    ...this.host.functions(),
    isFullAdmin: this.isFullAdmin(),
    hasPassword: this.signInType === 'users',
    isPerson: !usesStaticCredential(this.signInType),
  }));

  readonly customerItems = computed(() => buildCustomerItems(this.parts, this.viewer()));
  readonly contributorCustomerItems = this.host.contributorItems.customer;
  readonly adminEntries = computed(() =>
    buildAdminEntries(this.groups, this.parts, this.host.contributorItems.admin(), this.viewer()),
  );

  private readonly allAccountEntries = computed(() => buildAccountEntries(this.parts, this.viewer()));

  /** Pages of customers are not offered while the administration is open. */
  readonly accountItems = computed(() =>
    this.allAccountEntries()
      .filter(({ isCustomerPage }) => !isCustomerPage || this.mode() === 'user')
      .map(({ item }) => item),
  );
  readonly isAccountPageOpen = computed(() => {
    const path = this.location.url().split(/[?#]/)[0] ?? '';

    return this.allAccountEntries().some(({ item }) =>
      item.activePaths.some((active) => path === active || path.startsWith(`${active}/`)),
    );
  });

  /** Every entry of both modes: the quick search finds these and the pages below them. */
  readonly searchEntries = computed<QuickSearchNavEntry[]>(() => [
    ...[...this.customerItems(), ...this.contributorCustomerItems].map((item) => ({ item })),
    ...this.host.contributorItems.modules().map((item) => ({ item, group: this.modulesLabel })),
    ...this.allAccountEntries().map(({ item }) => ({ item, group: this.accountLabel })),
    ...(this.mayAdministrate() ? toSearchEntries(this.adminEntries()) : []),
  ]);

  constructor() {
    let hadAdminAccess = false;

    combineLatest([
      this.authentication.canAccessBillingAdministration$.pipe(distinctUntilChanged()),
      // The frame is created during the first navigation, when the address is still `/`. That must not count as a page
      // of the customer, so the current address only counts after a navigation.
      this.location.opened$.pipe(startWith(...(this.router.navigated ? [this.router.url] : []))),
    ])
      .pipe(takeUntilDestroyed())
      .subscribe(([canAccessAdmin, url]) => {
        this.currentMode.set(nextConsoleMode({ url, canAccessAdmin, hadAdminAccess, current: this.mode() }));
        hadAdminAccess = canAccessAdmin;
      });
  }

  /** Opens the home page of the mode, because the mode follows the page. */
  openMode(mode: ConsoleMode): void {
    if (mode !== this.mode()) void this.router.navigate(CONSOLE_MODE_HOME[mode]);
  }
}
