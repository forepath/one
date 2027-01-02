import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  type Type,
  ViewChild,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterModule } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  CartFacade,
  ContributorNavigationFacade,
  CustomerServicesFacade,
  CustomerProfileFacade,
  EmployeeProfileFacade,
  OffersFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT, LocaleService } from '@forepath/decabill/frontend/util-configuration';
import type { QuickSearchNavEntry } from '@forepath/decabill/frontend/util-contributor-host';
import {
  AuthenticationFacade,
  IDENTITY_AUTH_ENVIRONMENT,
  IdentityLegalBarComponent,
  IdentityLogoutConfirmModalComponent,
  usesStaticCredential,
} from '@forepath/identity/frontend';
import { ActionCenterFacade } from '@forepath/shared/frontend/data-access-action-center';
import { NotificationCenterFacade } from '@forepath/shared/frontend/data-access-notification-center';
import { AdminUpdatesFacade } from '@forepath/shared/frontend/data-access-updates';
import {
  ActionCenterPanelComponent,
  ActionCenterToggleComponent,
} from '@forepath/shared/frontend/feature-action-center';
import {
  NotificationCenterPanelComponent,
  NotificationCenterToggleComponent,
  NotificationToastHostComponent,
} from '@forepath/shared/frontend/feature-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  fpcCopyText,
  FpcTopBarComponent,
  FpcLanguageSwitcherComponent,
  FpcLoadingOverlayComponent,
  FpcNotificationIndicatorComponent,
  FpcSectionContainerComponent,
  FpcSidebarComponent,
  FpcSidebarPopoverComponent,
  FpcThemeSwitcherComponent,
  fpcSidebarNavEntries,
  fpcSidebarNavGroupActive,
  type FpcSidebarNavEntry,
  type FpcSidebarNavGroup,
} from '@forepath/shared/frontend/ui-components';
import { StandaloneLoadingService } from '@forepath/shared/frontend/util-loading-indicator';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { combineLatest, distinctUntilChanged, filter, map, startWith } from 'rxjs';

import { CartPanelComponent } from '../cart/cart-panel/cart-panel.component';
import { CartToggleComponent } from '../cart/cart-toggle/cart-toggle.component';
import {
  collectContributorNavItems,
  collectContributorPages,
  contributorPageNavItems,
} from '../contributors/contributor-ui.registry';
import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import type { ContributorNavItem } from '../contributors/contributor-ui.types';
import { CustomerEventsPreferenceComponent } from '../notifications/customer-events-preference/customer-events-preference.component';

import {
  CONSOLE_MODE_HOME,
  isAppsAdminUrl,
  isMcpAdminUrl,
  isPackagesUrl,
  isQueuesUrl,
  nextConsoleMode,
  type ConsoleMode,
} from './console-mode';
import { extensionsNavItems, isContributorPageUrl } from './contributor-page-nav';
import { customerNavItems } from './customer-nav';
import { contributorNavLinkActive } from './nav-link-active';
import { SidebarAreasComponent } from './sidebar-areas/sidebar-areas.component';

@Component({
  selector: 'framework-billing-console-container',
  imports: [
    CommonModule,
    RouterModule,
    IdentityLegalBarComponent,
    IdentityLogoutConfirmModalComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcTopBarComponent,
    FpcLanguageSwitcherComponent,
    FpcLoadingOverlayComponent,
    FpcNotificationIndicatorComponent,
    FpcSectionContainerComponent,
    FpcSidebarComponent,
    FpcSidebarPopoverComponent,
    FpcThemeSwitcherComponent,
    ActionCenterPanelComponent,
    ActionCenterToggleComponent,
    NotificationCenterPanelComponent,
    CustomerEventsPreferenceComponent,
    NotificationCenterToggleComponent,
    NotificationToastHostComponent,
    CartPanelComponent,
    CartToggleComponent,
    SidebarAreasComponent,
  ],
  styleUrl: './container.component.scss',
  templateUrl: './container.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class BillingConsoleContainerComponent implements OnInit {
  readonly logoutLabel = $localize`:@@featureContainer-logout:Logout`;
  private readonly authenticationFacade = inject(AuthenticationFacade);
  private readonly billingCapabilitiesFacade = inject(BillingCapabilitiesFacade);
  private readonly customerProfileFacade = inject(CustomerProfileFacade);
  private readonly employeeProfileFacade = inject(EmployeeProfileFacade);
  private readonly offersFacade = inject(OffersFacade);
  private readonly adminUpdatesFacade = inject(AdminUpdatesFacade);
  private readonly actionCenterFacade = inject(ActionCenterFacade);
  private readonly notificationCenterFacade = inject(NotificationCenterFacade);
  private readonly cartFacade = inject(CartFacade);
  private readonly contributorNavigationFacade = inject(ContributorNavigationFacade);
  private readonly customerServicesFacade = inject(CustomerServicesFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly standaloneLoadingService = inject(StandaloneLoadingService);
  protected readonly themeService = inject(ThemeService);
  protected readonly localeService = inject(LocaleService);
  protected readonly productName = inject(ENVIRONMENT).application.productName;
  private readonly authEnvironment = inject(IDENTITY_AUTH_ENVIRONMENT);

  readonly languageSwitcherAriaLabel = $localize`:@@featureContainer-languageSwitcherAriaLabel:Select language`;
  readonly toggleDarkModeTitle = $localize`:@@featureContainer-toggleDarkMode:Toggle dark mode`;
  readonly loadingFileLabel = $localize`:@@featureContainer-loadingFile:Loading file...`;
  readonly sidebarAriaLabel = $localize`:@@featureContainer-sidebarAriaLabel:Main navigation`;
  readonly sidebarCollapseLabel = $localize`:@@featureContainer-sidebarCollapse:Collapse sidebar`;
  readonly sidebarExpandLabel = $localize`:@@featureContainer-sidebarExpand:Expand sidebar`;
  private readonly sidebar = viewChild(FpcSidebarComponent);
  /** Width of the left rail (collapsed or expanded) so the action center overlay never covers it. */
  readonly sidebarInset = computed(() => this.sidebar()?.layoutWidth() ?? '0px');
  readonly modeLabel = $localize`:@@featureContainer-mode:Mode`;
  readonly modeTitle = $localize`:@@featureContainer-modeTitle:Switch between user and admin mode`;
  /** Entries of the Mode popover: the customer pages (user) and the administration (admin). */
  readonly modeOptions: { mode: ConsoleMode; icon: string; label: string; title: string }[] = [
    {
      mode: 'user',
      icon: 'bi-person',
      label: $localize`:@@featureContainer-modeUser:User`,
      title: $localize`:@@featureContainer-modeUserTitle:User mode: plans, invoices and offers`,
    },
    {
      mode: 'admin',
      icon: 'bi-person-gear',
      label: $localize`:@@featureContainer-modeAdmin:Admin`,
      title: $localize`:@@featureContainer-modeAdminTitle:Admin mode: tenant overview and administration`,
    },
  ];

  /** True when console uses users (email/password) authentication. */
  readonly isUsersAuth = this.authEnvironment.authentication.type === 'users';

  /** True when Personal Access Tokens UI is available (users, oidc or saml; not api-key / mtls). */
  readonly isPatUiEnabled = !usesStaticCredential(this.authEnvironment.authentication.type);

  private readonly contributorUis = inject(CONTRIBUTOR_UI_MODULES);

  /** @deprecated Static contributor items (`navItems`); customer add-on areas are listed in the dashboard's "Modules" tab. */
  readonly contributorCustomerNavItems = collectContributorNavItems(this.contributorUis).customer;

  private readonly contributorPages = collectContributorPages(this.contributorUis);

  /** Fixed pages of the customer sidebar. */
  readonly customerNavItems = customerNavItems();

  /** Add-on pages of the customer (sidebar area "Modules"). */
  private readonly addonCustomerNavItems = toSignal(
    this.contributorNavigationFacade.customerEntries$.pipe(
      map((entries) => contributorPageNavItems(entries, this.contributorPages.customer, 'customer')),
    ),
    { initialValue: [] as ContributorNavItem[] },
  );

  /** Add-on entries of the admin "Extensions" area. */
  private readonly addonAdminNavItems = toSignal(
    this.contributorNavigationFacade.adminEntries$.pipe(
      map((entries) => contributorPageNavItems(entries, this.contributorPages.admin, 'admin')),
    ),
    { initialValue: [] as ContributorNavItem[] },
  );

  /**
   * True when on the main clients mask (not editor, deployments, etc.)
   */
  readonly isMainMask = toSignal(
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        map(() => this.router.url),
        startWith(this.router.url),
      )
      .pipe(
        map(
          (url) =>
            url.includes('/dashboard') ||
            url.includes('/subscriptions') ||
            url.includes('/orders') ||
            url.includes('/promotions') ||
            url.includes('/offers') ||
            url.includes('/invoices') ||
            url.startsWith('/documents') ||
            url.startsWith('/cloud-accounts') ||
            url.includes('/projects') ||
            url.includes('/administration') ||
            url.includes('/users') ||
            url.includes('/webhooks') ||
            url.includes('/updates') ||
            isPackagesUrl(url) ||
            isQueuesUrl(url) ||
            url.includes('/settings/tokens') ||
            url.includes('/settings/apps') ||
            isAppsAdminUrl(url) ||
            isMcpAdminUrl(url) ||
            isContributorPageUrl(url) ||
            url.includes('/settings/security'),
        ),
      ),
    {
      initialValue:
        this.router.url.includes('/dashboard') ||
        this.router.url.includes('/subscriptions') ||
        this.router.url.includes('/orders') ||
        this.router.url.includes('/promotions') ||
        this.router.url.includes('/offers') ||
        this.router.url.includes('/invoices') ||
        this.router.url.startsWith('/documents') ||
        this.router.url.startsWith('/cloud-accounts') ||
        this.router.url.includes('/projects') ||
        this.router.url.includes('/administration') ||
        this.router.url.includes('/users') ||
        this.router.url.includes('/webhooks') ||
        this.router.url.includes('/updates') ||
        isPackagesUrl(this.router.url) ||
        isQueuesUrl(this.router.url) ||
        this.router.url.includes('/settings/tokens') ||
        this.router.url.includes('/settings/apps') ||
        isAppsAdminUrl(this.router.url) ||
        isMcpAdminUrl(this.router.url) ||
        isContributorPageUrl(this.router.url) ||
        this.router.url.includes('/settings/security'),
    },
  );

  /**
   * Observable indicating whether the user is authenticated
   */
  readonly isAuthenticated$ = this.authenticationFacade.isAuthenticated$;

  /**
   * Show a header badge when authenticator (TOTP) is not enrolled (users auth only).
   */
  readonly showSecurityAuthenticatorBadge$ = this.authenticationFacade.twoFactorStatus$.pipe(
    // Hint until a strong second factor (authenticator app or security key / passkey) is set up.
    map((status) => status != null && !status.totpEnabled && !status.webauthnEnabled),
  );

  /**
   * Logged-in user's customer number when a billing profile exists; otherwise null.
   */
  readonly customerNumber = toSignal(
    this.customerProfileFacade.getCustomerProfile$().pipe(
      map((profile) => {
        const customerNumber = profile?.customerNumber?.trim();

        return customerNumber ? customerNumber : null;
      }),
    ),
    { initialValue: null as string | null },
  );

  /** Logged-in admin's / manager's employee number when an employee profile exists; otherwise null. */
  readonly employeeNumber = toSignal(this.employeeProfileFacade.employeeNumber$, {
    initialValue: null as string | null,
  });

  /**
   * Number in the top bar: the employee number in admin mode, the customer number in user mode (nothing when the
   * matching profile does not exist). Same badge, same copy behaviour.
   */
  readonly headerNumberKind = computed<'employee' | 'customer'>(() =>
    this.consoleMode() === 'admin' ? 'employee' : 'customer',
  );
  readonly headerCustomerNumber = computed(() =>
    this.headerNumberKind() === 'employee' ? this.employeeNumber() : this.customerNumber(),
  );

  /**
   * True when the user can access the user manager (admin with users, oidc or saml auth).
   * This also implies that the user can access the administration console.
   */
  readonly canAccessAdministration$ = this.authenticationFacade.canAccessBillingAdministration$;
  /**
   * The action center (to-dos, top-bar bulb + right sidebar) for admins and managers, in both console modes:
   * choosing a to-do switches into the mode of its page.
   */
  readonly actionCenterAvailable = toSignal(this.authenticationFacade.canAccessBillingAdministration$, {
    initialValue: false,
  });
  readonly actionCenterOpen = toSignal(this.actionCenterFacade.panelOpen$, { initialValue: false });
  /** The notification center (top-bar bell + right sidebar) for every signed-in user. */
  readonly notificationCenterOpen = toSignal(this.notificationCenterFacade.panelOpen$, { initialValue: false });
  /** The cart (top-bar toggle + right sidebar) for every signed-in user; it never shares the sidebar with the to-dos. */
  readonly signedIn = toSignal(this.authenticationFacade.isAuthenticated$, { initialValue: false });
  readonly cartOpen = toSignal(this.cartFacade.panelOpen$, { initialValue: false });
  /** The checkout page shows the whole cart: the cart sidebar never shows there. */
  private readonly onCheckoutPage$ = this.router.events.pipe(
    filter((e): e is NavigationEnd => e instanceof NavigationEnd),
    map(() => this.router.url),
    startWith(this.router.url),
    map((url) => isCheckoutUrl(url)),
    distinctUntilChanged(),
  );
  readonly onCheckoutPage = toSignal(this.onCheckoutPage$, { initialValue: isCheckoutUrl(this.router.url) });
  /** Admins only: settings and identity apps (managers share the rest of the administration). */
  readonly canAccessAdminOnlyAdministration = toSignal(this.authenticationFacade.canAccessAdminOnlyAdministration$, {
    initialValue: false,
  });
  readonly updatesAttentionBadge$ = this.adminUpdatesFacade.hasAttention$;
  readonly offersPendingBadge = toSignal(this.offersFacade.getPendingBadgeCount$(), { initialValue: 0 });

  readonly datevExportEnabled = toSignal(this.billingCapabilitiesFacade.datevExportEnabled$, {
    initialValue: false,
  });

  readonly globalViewsAllowed = toSignal(this.billingCapabilitiesFacade.globalViewsAllowed$, { initialValue: false });

  readonly accountingEnabled = toSignal(this.billingCapabilitiesFacade.accountingEnabled$, {
    initialValue: false,
  });

  /**
   * Sidebar mode: `user` (customer pages) or `admin` (administration, admins and managers only). Follows the page
   * (administration pages switch to admin, customer pages to user, account pages keep the mode) and starts in the
   * highest available mode at login.
   */
  readonly consoleMode = signal<ConsoleMode>('user');
  /** Home of the current mode: the logo and the Mode switch lead there. */
  readonly modeHome = computed(() => CONSOLE_MODE_HOME[this.consoleMode()]);

  modePopoverOpen = false;

  private readonly modulesLabel = $localize`:@@featureOverview-tabAddons:Modules`;
  readonly accountPopoverAriaLabel = $localize`:@@featureContainer-accountTitle:Account`;

  /** Account popover (above Admin): the user's own security settings, tokens and authorized apps. */
  private readonly allAccountNavItems: ContributorNavItem[] = [
    ...(this.isUsersAuth
      ? [
          {
            routerLink: ['/settings/security'],
            activePaths: ['/settings/security'],
            icon: 'bi-shield-lock',
            navKey: 'security',
            title: $localize`:@@featureContainer-securityTitle:Security`,
            label: $localize`:@@featureContainer-security:Security`,
          },
        ]
      : []),
    ...(this.isPatUiEnabled
      ? [
          {
            routerLink: ['/settings/tokens'],
            activePaths: ['/settings/tokens'],
            icon: 'bi-key',
            navKey: 'tokens',
            title: $localize`:@@featureContainer-tokensTitle:Access Tokens`,
            label: $localize`:@@featureContainer-tokens:Tokens`,
          },
          {
            routerLink: ['/settings/apps'],
            activePaths: ['/settings/apps'],
            icon: 'bi-plug',
            navKey: 'apps',
            title: $localize`:@@featureContainer-authorizedAppsTitle:Authorized apps`,
            label: $localize`:@@featureContainer-authorizedApps:Apps`,
          },
        ]
      : []),
    {
      routerLink: ['/cloud-accounts'],
      activePaths: ['/cloud-accounts'],
      icon: 'bi-cloud',
      navKey: 'cloud-accounts',
      title: $localize`:@@featureContainer-cloudAccountsTitle:Cloud accounts`,
      label: $localize`:@@featureContainer-cloudAccounts:Cloud accounts`,
    },
  ];

  /** The cloud accounts are a customer page: not offered in administration mode. */
  readonly accountNavItems = computed(() =>
    this.allAccountNavItems.filter((item) => item.navKey !== 'cloud-accounts' || this.consoleMode() === 'user'),
  );

  readonly showAccountNav$ = this.authenticationFacade.isAuthenticated$.pipe(
    map((authenticated) => authenticated && this.accountNavItems().length > 0),
  );

  readonly isAccountRouteActive = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
      map((url) => this.isAccountNavUrl(url)),
    ),
    { initialValue: this.isAccountNavUrl(this.router.url) },
  );

  accountPopoverOpen = false;

  @ViewChild(IdentityLogoutConfirmModalComponent)
  private logoutConfirmModal?: IdentityLogoutConfirmModalComponent;

  /**
   * Display label for the current user's role. Admin for api-key / mtls auth, otherwise user.role capitalized.
   */
  readonly userRoleDisplay$ = combineLatest([
    this.authenticationFacade.isAuthenticated$,
    this.authenticationFacade.authenticationType$,
    this.authenticationFacade.user$,
  ]).pipe(
    map(([isAuthenticated, authType, user]) => {
      if (!isAuthenticated) return null;

      if (usesStaticCredential(authType)) return 'Admin';

      const role = user?.role;

      return role ? role.charAt(0).toUpperCase() + role.slice(1) : null;
    }),
  );

  /**
   * Signal indicating if we're in file-only mode (file query parameter is set)
   */
  readonly fileOnlyMode = toSignal(this.route.queryParams.pipe(map((params) => !!params['standalone'])), {
    initialValue: false,
  });

  /**
   * Signal indicating if standalone loading spinner should be shown
   */
  readonly showStandaloneLoading = this.standaloneLoadingService.isLoading;

  getRoleAriaLabel(role: string): string {
    return $localize`:@@featureContainer-ariaLabelRole:Role ${role}:role:`;
  }

  private readonly copyCustomerNumberText = $localize`:@@featureContainer-copyCustomerNumber:Copy customer number`;
  private readonly customerNumberCopiedText = $localize`:@@featureContainer-customerNumberCopied:Customer number copied`;
  private readonly copyEmployeeNumberText = $localize`:@@featureContainer-copyEmployeeNumber:Copy employee number`;
  private readonly employeeNumberCopiedText = $localize`:@@featureContainer-employeeNumberCopied:Employee number copied`;
  get copyCustomerNumberLabel(): string {
    return this.headerNumberKind() === 'employee' ? this.copyEmployeeNumberText : this.copyCustomerNumberText;
  }
  get customerNumberCopiedLabel(): string {
    return this.headerNumberKind() === 'employee' ? this.employeeNumberCopiedText : this.customerNumberCopiedText;
  }
  /** The customer number was just copied: the chip shows a check mark for a moment. */
  readonly customerNumberCopied = signal(false);
  readonly customerNumberHovered = signal(false);
  readonly customerNumberFocused = signal(false);
  /** Hash at rest, the copy icon while hovered or focused, a check mark right after copying. */
  readonly customerNumberIcon = computed(() =>
    this.customerNumberCopied()
      ? 'bi bi-check2'
      : this.customerNumberHovered() || this.customerNumberFocused()
        ? 'bi bi-copy'
        : 'bi bi-hash',
  );
  private customerNumberCopiedTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly clearCustomerNumberCopiedTimer = inject(DestroyRef).onDestroy(() => {
    if (this.customerNumberCopiedTimer) clearTimeout(this.customerNumberCopiedTimer);
  });

  /** Only keyboard focus shows the copy icon: a click also focuses the chip, which must not keep it after leaving. */
  onCustomerNumberFocus(event: FocusEvent): void {
    const target = event.target as HTMLElement | null;

    this.customerNumberFocused.set(target?.matches?.(':focus-visible') ?? false);
  }

  copyCustomerNumber(customerNumber: string): void {
    fpcCopyText(customerNumber);
    this.customerNumberCopied.set(true);

    if (this.customerNumberCopiedTimer) {
      clearTimeout(this.customerNumberCopiedTimer);
    }

    this.customerNumberCopiedTimer = setTimeout(() => {
      this.customerNumberCopiedTimer = null;
      this.customerNumberCopied.set(false);
    }, 1500);
  }

  getCustomerNumberAriaLabel(customerNumber: string): string {
    if (this.headerNumberKind() === 'employee') {
      return $localize`:@@featureContainer-employeeNumberAria:Employee number ${customerNumber}:employeeNumber:`;
    }

    return $localize`:@@featureContainer-customerNumberAria:Customer number ${customerNumber}:customerNumber:`;
  }

  /**
   * Locales are served as separate builds, so switching requires a full document load.
   */
  onLocaleChange(localeCode: string | null): void {
    if (!localeCode) {
      return;
    }

    window.location.href = this.localeService.getLanguageSwitchUrl(localeCode);
  }

  /**
   * Initialize component and check authentication status
   */
  ngOnInit(): void {
    this.authenticationFacade.checkAuthentication();

    this.authenticationFacade.isAuthenticated$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((isAuthenticated) => {
        if (isAuthenticated) {
          this.customerProfileFacade.loadCustomerProfile();

          if (this.isUsersAuth) {
            this.authenticationFacade.loadTwoFactorStatus();
          }

          this.offersFacade.loadOffersSummary({ silent: true });
          this.contributorNavigationFacade.load();
        } else {
          this.customerProfileFacade.clearCustomerProfile();
          this.offersFacade.clearOffers();
          this.contributorNavigationFacade.clear();
          this.customerServicesFacade.clear();
        }
      });

    // Console mode follows the page and the role (see `nextConsoleMode`).
    let hadAdminAccess = false;

    combineLatest([
      this.authenticationFacade.canAccessBillingAdministration$.pipe(distinctUntilChanged()),
      this.router.events.pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        map(() => this.router.url),
        // The shell is created during the first navigation, when `router.url` is still `/`: start from the current
        // URL only once a navigation has completed (otherwise `/` would count as a user page).
        startWith(...(this.router.navigated ? [this.router.url] : [])),
      ),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([canAccessAdmin, url]) => {
        this.consoleMode.set(nextConsoleMode({ url, canAccessAdmin, hadAdminAccess, current: this.consoleMode() }));
        hadAdminAccess = canAccessAdmin;
      });

    this.authenticationFacade.canAccessBillingAdministration$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((canAccess) => {
        if (canAccess) {
          this.billingCapabilitiesFacade.loadCapabilities();
          this.adminUpdatesFacade.loadStatus();
        }
      });

    // Own employee profile (admins and managers; its number shows in admin mode). Reloaded per signed-in account.
    combineLatest([
      this.authenticationFacade.isAuthenticated$.pipe(distinctUntilChanged()),
      this.authenticationFacade.canAccessBillingAdministration$.pipe(distinctUntilChanged()),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([isAuthenticated, canAccess]) => {
        if (isAuthenticated && canAccess && this.isUsersAuth) {
          this.employeeProfileFacade.loadEmployeeProfile();
        } else {
          this.employeeProfileFacade.clearEmployeeProfile();
        }
      });

    // Live to-dos while the signed-in user may administrate; disconnect on sign-out or role loss.
    this.authenticationFacade.canAccessBillingAdministration$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((canAccess) => {
        if (canAccess) {
          this.actionCenterFacade.connect();
        } else {
          this.actionCenterFacade.disconnect();
        }
      });
    this.destroyRef.onDestroy(() => this.actionCenterFacade.disconnect());

    // Live cart counter for every signed-in user; the cart is forgotten on sign-out.
    this.authenticationFacade.isAuthenticated$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((isAuthenticated) => {
        if (isAuthenticated) {
          this.cartFacade.connect();
        } else {
          this.cartFacade.disconnect();
        }
      });
    this.destroyRef.onDestroy(() => this.cartFacade.disconnect());

    // Live notifications (toasts + notification center) for every signed-in user; sign-out forgets them.
    this.authenticationFacade.isAuthenticated$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((isAuthenticated) => {
        if (isAuthenticated) {
          this.notificationCenterFacade.connect();
        } else {
          this.notificationCenterFacade.disconnect();
        }
      });
    this.destroyRef.onDestroy(() => this.notificationCenterFacade.disconnect());

    // Cart, to-dos and notifications share the right-hand sidebar: the one opened last closes the others.
    let previouslyOpen: readonly boolean[] = [false, false, false];
    const closers = [
      () => this.cartFacade.close(),
      () => this.actionCenterFacade.setPanelOpen(false),
      () => this.notificationCenterFacade.setPanelOpen(false),
    ];

    combineLatest([
      this.cartFacade.panelOpen$,
      this.actionCenterFacade.panelOpen$,
      this.notificationCenterFacade.panelOpen$,
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((open) => {
        const opened = open.findIndex((isOpen, index) => isOpen && !previouslyOpen[index]);

        previouslyOpen = open;

        if (opened >= 0) {
          open.forEach((isOpen, index) => {
            if (isOpen && index !== opened) {
              closers[index]();
            }
          });
        }
      });

    // On the checkout page the cart sidebar stays closed (opening it there, e.g. from the top bar, does nothing).
    combineLatest([this.cartFacade.panelOpen$, this.onCheckoutPage$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([cartOpen, onCheckout]) => {
        if (cartOpen && onCheckout) {
          this.cartFacade.close();
        }
      });

    // Check initial query params immediately
    const initialParams = this.route.snapshot.queryParams;
    const isStandalone = !!initialParams['standalone'];

    if (isStandalone) {
      this.standaloneLoadingService.setLoading(true);
    }

    // Watch for query parameter changes
    this.route.queryParams.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const isStandalone = !!params['standalone'];

      if (isStandalone) {
        this.standaloneLoadingService.setLoading(true);
      } else {
        this.standaloneLoadingService.setLoading(false);
      }
    });
  }

  /**
   * Opens logout confirmation before ending all active sessions.
   */
  onLogoutClick(): void {
    this.logoutConfirmModal?.open();
  }

  /**
   * Handles confirmed logout action
   */
  onLogoutConfirmed(result: { invalidateAllSessions: boolean }): void {
    this.authenticationFacade.logout(result.invalidateAllSessions);
  }

  /**
   * Admin sidebar (admin mode): Overview, then one tile per area that opens a popover with its pages; recomputed when
   * the DATEV / accounting capabilities or the role flip. Areas with a single visible page show that page directly.
   */
  readonly adminNavEntries = computed<FpcSidebarNavEntry<ContributorNavItem>[]>(() => {
    const isFullAdmin = this.canAccessAdminOnlyAdministration();
    const items: ContributorNavItem[] = [
      {
        routerLink: ['/administration/overview'],
        activePaths: ['/administration/overview'],
        icon: 'bi-speedometer2',
        title: $localize`:@@featureContainer-adminOverviewTitle:Dashboard`,
        label: $localize`:@@featureContainer-adminOverview:Dashboard`,
      },
      {
        routerLink: ['/administration/service-types'],
        activePaths: ['/administration/service-types', '/administration/dns-zones'],
        icon: 'bi-box',
        title: $localize`:@@featureContainer-serviceTypesTitle:Providers`,
        label: $localize`:@@featureContainer-serviceTypes:Providers`,
      },
      {
        routerLink: ['/administration/scripts'],
        activePaths: ['/administration/scripts'],
        icon: 'bi-sliders',
        title: $localize`:@@featureContainer-scriptsTitle:Scripts`,
        label: $localize`:@@featureContainer-scripts:Scripts`,
      },
      {
        routerLink: ['/administration/addons'],
        activePaths: ['/administration/addons'],
        icon: 'bi-puzzle',
        title: $localize`:@@featureContainer-addonsTitle:Add-ons`,
        label: $localize`:@@featureContainer-addons:Add-ons`,
      },
      {
        routerLink: ['/administration/meters'],
        activePaths: ['/administration/meters'],
        icon: 'bi-speedometer2',
        title: $localize`:@@featureContainer-metersTitle:Meters`,
        label: $localize`:@@featureContainer-meters:Meters`,
      },
      {
        routerLink: ['/administration/service-plans'],
        activePaths: ['/administration/service-plans'],
        icon: 'bi-cart',
        title: $localize`:@@featureContainer-servicePlansTitle:Plans`,
        label: $localize`:@@featureContainer-servicePlans:Plans`,
      },
      {
        routerLink: ['/administration/subscriptions'],
        activePaths: ['/administration/subscriptions'],
        icon: 'bi-collection',
        title: $localize`:@@featureContainer-adminSubscriptionsTitle:Subscriptions`,
        label: $localize`:@@featureContainer-adminSubscriptions:Subscriptions`,
      },
      {
        routerLink: ['/administration/article-orders'],
        activePaths: ['/administration/article-orders'],
        icon: 'bi-bag-check',
        title: $localize`:@@featureContainer-adminArticleOrdersTitle:Goods`,
        label: $localize`:@@featureContainer-adminArticleOrders:Goods`,
      },
      {
        routerLink: ['/administration/backorders'],
        activePaths: ['/administration/backorders'],
        icon: 'bi-box-seam',
        title: $localize`:@@featureContainer-adminBackordersTitle:Backorders`,
        label: $localize`:@@featureContainer-adminBackorders:Backorders`,
      },
      {
        routerLink: ['/administration/promotions'],
        activePaths: ['/administration/promotions'],
        icon: 'bi-tag',
        title: $localize`:@@featureContainer-adminPromotionsTitle:Promotions`,
        label: $localize`:@@featureContainer-adminPromotions:Promotions`,
      },
      {
        routerLink: ['/administration/offers'],
        activePaths: ['/administration/offers'],
        icon: 'bi-file-earmark-text',
        title: $localize`:@@featureContainer-adminOffersTitle:Offers`,
        label: $localize`:@@featureContainer-adminOffers:Offers`,
      },
      {
        routerLink: ['/updates'],
        activePaths: ['/updates'],
        icon: 'bi-arrow-repeat',
        navKey: 'updates',
        title: $localize`:@@featureContainer-updatesTitle:Updates`,
        label: $localize`:@@featureContainer-updates:Updates`,
      },
      {
        routerLink: ['/webhooks'],
        activePaths: ['/webhooks'],
        icon: 'bi-broadcast',
        title: $localize`:@@featureContainer-webhooksTitle:Webhooks`,
        label: $localize`:@@featureContainer-webhooks:Webhooks`,
      },
      {
        routerLink: ['/users'],
        activePaths: ['/users'],
        icon: 'bi-people',
        title: $localize`:@@featureContainer-userManagementTitle:User Management`,
        label: $localize`:@@featureContainer-users:Users`,
      },
      ...(isFullAdmin
        ? [
            {
              routerLink: ['/apps'],
              activePaths: ['/apps'],
              icon: 'bi-app-indicator',
              title: $localize`:@@featureContainer-appsTitle:App management`,
              label: $localize`:@@featureContainer-apps:Apps`,
            },
            {
              routerLink: ['/mcp'],
              activePaths: ['/mcp'],
              icon: 'bi-stars',
              title: $localize`:@@featureContainer-mcpTitle:MCP server for AI clients`,
              label: $localize`:@@featureContainer-mcp:MCP server`,
            },
          ]
        : []),
      {
        routerLink: ['/administration/customer-profiles'],
        activePaths: ['/administration/customer-profiles'],
        icon: 'bi-person-badge',
        title: $localize`:@@featureContainer-adminProfilesTitle:Billing Profiles`,
        label: $localize`:@@featureContainer-adminProfiles:Customers`,
      },
      ...(isFullAdmin
        ? [
            {
              routerLink: ['/administration/employee-profiles'],
              activePaths: ['/administration/employee-profiles'],
              icon: 'bi-person-vcard',
              title: $localize`:@@featureContainer-adminEmployeeProfilesTitle:Employee profiles`,
              label: $localize`:@@featureContainer-adminEmployeeProfiles:Employees`,
            },
          ]
        : []),
      {
        routerLink: ['/administration/supplier-profiles'],
        activePaths: ['/administration/supplier-profiles'],
        icon: 'bi-truck',
        title: $localize`:@@featureContainer-adminSupplierProfilesTitle:Supplier Profiles`,
        label: $localize`:@@featureContainer-adminSupplierProfiles:Suppliers`,
      },
      {
        routerLink: ['/administration/projects'],
        activePaths: ['/administration/projects'],
        icon: 'bi-kanban-fill',
        title: $localize`:@@featureContainer-adminProjectsTitle:Projects`,
        label: $localize`:@@featureContainer-adminProjects:Projects`,
      },
      {
        routerLink: ['/administration/inventory'],
        activePaths: ['/administration/inventory'],
        icon: 'bi-box-seam',
        title: $localize`:@@featureContainer-adminInventoryTitle:Inventory`,
        label: $localize`:@@featureContainer-adminInventory:Inventory`,
      },
      {
        routerLink: ['/administration/shipments'],
        activePaths: ['/administration/shipments'],
        icon: 'bi-send',
        title: $localize`:@@featureContainer-adminShipmentsTitle:Shipments`,
        label: $localize`:@@featureContainer-adminShipments:Shipments`,
      },
      {
        routerLink: ['/administration/vehicles'],
        activePaths: ['/administration/vehicles'],
        icon: 'bi-truck',
        title: $localize`:@@featureVehiclesNavEntry-title:Fleet: vehicles, logbook, fuel, maintenance and accidents`,
        label: $localize`:@@featureVehiclesNavEntry-label:Vehicles`,
      },
      {
        routerLink: ['/administration/billing'],
        activePaths: ['/administration/billing'],
        icon: 'bi-receipt-cutoff',
        title: $localize`:@@featureContainer-adminBillingTitle:Billing`,
        label: $localize`:@@featureContainer-adminBilling:Billing`,
      },
      {
        routerLink: ['/administration/dunning'],
        activePaths: ['/administration/dunning'],
        icon: 'bi-envelope-exclamation',
        title: $localize`:@@featureContainer-adminDunningTitle:Dunning: reminders and collection`,
        label: $localize`:@@featureContainer-adminDunning:Dunning`,
      },
      {
        routerLink: ['/administration/documents'],
        activePaths: ['/administration/documents'],
        inactivePaths: [
          '/administration/documents/templates',
          '/administration/documents/building-blocks',
          '/administration/documents/signing-keys',
        ],
        icon: 'bi-file-earmark-text',
        title: $localize`:@@featureContainer-adminDocumentsListTitle:Documents`,
        label: $localize`:@@featureContainer-adminDocuments:Documents`,
      },
      {
        routerLink: ['/administration/documents/templates'],
        activePaths: ['/administration/documents/templates'],
        icon: 'bi-file-earmark-ruled',
        title: $localize`:@@featureContainer-adminDocumentTemplatesTitle:Document templates`,
        label: $localize`:@@featureContainer-adminDocumentTemplates:Templates`,
      },
      {
        routerLink: ['/administration/documents/building-blocks'],
        activePaths: ['/administration/documents/building-blocks'],
        icon: 'bi-puzzle',
        title: $localize`:@@featureContainer-adminDocumentBlocksTitle:Reusable building blocks of documents`,
        label: $localize`:@@featureContainer-adminDocumentBlocks:Building blocks`,
      },
      ...(isFullAdmin
        ? [
            {
              routerLink: ['/administration/documents/signing-keys'],
              activePaths: ['/administration/documents/signing-keys'],
              icon: 'bi-key',
              title: $localize`:@@featureContainer-adminSigningKeysTitle:Document signing keys and root certificates`,
              label: $localize`:@@featureContainer-adminSigningKeys:Signing keys`,
            },
          ]
        : []),
      {
        routerLink: ['/administration/file-explorer'],
        activePaths: ['/administration/file-explorer'],
        icon: 'bi-folder2-open',
        title: $localize`:@@featureContainer-adminFileExplorerTitle:File Explorer`,
        label: $localize`:@@featureContainer-adminFileExplorer:Files`,
      },
      {
        routerLink: ['/administration/spooler'],
        activePaths: ['/administration/spooler'],
        icon: 'bi-printer',
        title: $localize`:@@featureContainer-adminSpoolerTitle:Spooler: printouts and document sends`,
        label: $localize`:@@featureContainer-adminSpooler:Spooler`,
      },
      ...(isFullAdmin
        ? [
            {
              routerLink: ['/administration/settings'],
              activePaths: ['/administration/settings'],
              icon: 'bi-sliders',
              title: $localize`:@@featureContainer-adminSettingsTitle:Settings`,
              label: $localize`:@@featureContainer-adminSettings:Settings`,
            },
          ]
        : []),
    ];

    // A queue holds the jobs of all tenants, and a package can read all of their data
    if (isFullAdmin && this.globalViewsAllowed()) {
      items.push({
        routerLink: ['/packages'],
        activePaths: ['/packages'],
        icon: 'bi-box-seam',
        title: $localize`:@@featureContainer-packagesTitle:Packages: additional software inside the application`,
        label: $localize`:@@featureContainer-packages:Packages`,
      });
      items.push({
        routerLink: ['/queues'],
        activePaths: ['/queues'],
        icon: 'bi-stack',
        title: $localize`:@@featureContainer-queuesTitle:Queues: background jobs, schedules and services`,
        label: $localize`:@@featureContainer-queues:Queues`,
      });
    }

    if (this.datevExportEnabled()) {
      items.push({
        routerLink: ['/administration/datev-exports'],
        activePaths: ['/administration/datev-exports'],
        icon: 'bi-file-earmark-spreadsheet',
        title: $localize`:@@featureContainer-adminDatevExportsTitle:DATEV Exports`,
        label: $localize`:@@featureContainer-adminDatevExports:DATEV`,
      });
    }

    items.push({
      routerLink: ['/administration/cost-centers'],
      activePaths: ['/administration/cost-centers'],
      icon: 'bi-diagram-3',
      title: $localize`:@@featureContainer-adminCostCentersTitle:Cost accounting`,
      label: $localize`:@@featureContainer-adminCostCenters:Cost centers`,
    });

    items.push({
      routerLink: ['/administration/exchange-rates'],
      activePaths: ['/administration/exchange-rates'],
      icon: 'bi-currency-exchange',
      title: $localize`:@@featureContainer-adminExchangeRatesTitle:Exchange rates`,
      label: $localize`:@@featureContainer-adminExchangeRates:Exchange rates`,
    });

    if (this.accountingEnabled()) {
      items.push({
        routerLink: ['/administration/accounting'],
        activePaths: ['/administration/accounting'],
        icon: 'bi-journal-bookmark',
        title: $localize`:@@featureContainer-adminAccountingTitle:Accounting`,
        label: $localize`:@@featureContainer-adminAccounting:Accounting`,
      });
    }

    const byPath = new Map(items.map((item) => [item.routerLink.join('/'), item]));
    const pick = (...paths: string[]) =>
      paths.map((path) => byPath.get(path)).filter((item): item is ContributorNavItem => item !== undefined);
    const groups: FpcSidebarNavGroup<ContributorNavItem>[] = [
      {
        key: 'overview',
        icon: 'bi-speedometer2',
        label: '',
        title: '',
        items: pick('/administration/overview'),
      },
      {
        key: 'sales',
        icon: 'bi-briefcase',
        title: $localize`:@@featureContainer-navGroupSalesTitle:Sales: customers, subscriptions, article orders, offers and promotions`,
        label: $localize`:@@featureContainer-navGroupSales:Sales`,
        items: pick(
          '/administration/customer-profiles',
          '/administration/subscriptions',
          '/administration/article-orders',
          '/administration/backorders',
          '/administration/offers',
          '/administration/promotions',
        ),
      },
      {
        key: 'finance',
        icon: 'bi-bank',
        title: $localize`:@@featureContainer-navGroupFinanceTitle:Finance: billing, dunning, accounting, cost centers and DATEV`,
        label: $localize`:@@featureContainer-navGroupFinance:Finance`,
        items: pick(
          '/administration/billing',
          '/administration/dunning',
          '/administration/accounting',
          '/administration/cost-centers',
          '/administration/exchange-rates',
          '/administration/datev-exports',
        ),
      },
      {
        key: 'operations',
        icon: 'bi-clipboard-data',
        title: $localize`:@@featureContainer-navGroupOperationsTitle2:Operations: projects, suppliers, inventory, shipments and vehicles`,
        label: $localize`:@@featureContainer-navGroupOperations:Operations`,
        items: pick(
          '/administration/projects',
          '/administration/supplier-profiles',
          '/administration/inventory',
          '/administration/shipments',
          '/administration/vehicles',
        ),
      },
      {
        key: 'documents',
        icon: 'bi-file-earmark-text',
        title: $localize`:@@featureContainer-navGroupDocumentsTitle2:Documents: documents, templates, building blocks, files, spooler and signing keys`,
        label: $localize`:@@featureContainer-navGroupDocuments:Documents`,
        items: pick(
          '/administration/documents',
          '/administration/documents/templates',
          '/administration/documents/building-blocks',
          '/administration/file-explorer',
          '/administration/spooler',
          '/administration/documents/signing-keys',
        ),
      },
      {
        key: 'catalog',
        icon: 'bi-boxes',
        title: $localize`:@@featureContainer-navGroupCatalogTitle:Catalog: plans, providers, configs, add-ons and meters`,
        label: $localize`:@@featureContainer-navGroupCatalog:Catalog`,
        items: pick(
          '/administration/service-plans',
          '/administration/service-types',
          '/administration/scripts',
          '/administration/addons',
          '/administration/meters',
        ),
      },
      {
        // HR area (admins only; managers have no item, so the tile disappears). Kept as a group with one item: more
        // HR pages follow.
        key: 'hr',
        icon: 'bi-person-vcard',
        title: $localize`:@@featureContainer-navGroupHrTitle:HR: employees`,
        label: $localize`:@@featureContainer-navGroupHr:HR`,
        items: pick('/administration/employee-profiles'),
        keepGroup: true,
      },
      {
        key: 'extensions',
        icon: 'bi-plugin',
        title: $localize`:@@featureContainer-navGroupExtensionsTitle:Extensions`,
        label: $localize`:@@featureContainer-navGroupExtensions:Extensions`,
        items: extensionsNavItems(collectContributorNavItems(this.contributorUis).admin, this.addonAdminNavItems()),
      },
      {
        key: 'system',
        icon: 'bi-gear',
        title: $localize`:@@featureContainer-navGroupSystemTitle:System: users, apps, webhooks, queues, updates and settings`,
        label: $localize`:@@featureContainer-navGroupSystem:System`,
        items: pick(
          '/users',
          '/apps',
          '/mcp',
          '/webhooks',
          '/queues',
          '/packages',
          '/updates',
          '/administration/settings',
        ),
      },
    ];

    return fpcSidebarNavEntries(groups);
  });

  /** Every navigation entry the user sees in either mode: the quick search finds these and the pages below them. */
  readonly quickSearchNavigation = computed<QuickSearchNavEntry[]>(() => [
    ...[...this.customerNavItems, ...this.contributorCustomerNavItems].map((item) => ({ item })),
    ...this.addonCustomerNavItems().map((item) => ({ item, group: this.modulesLabel })),
    ...this.allAccountNavItems.map((item) => ({ item, group: this.accountPopoverAriaLabel })),
    ...(this.actionCenterAvailable()
      ? this.adminNavEntries().flatMap((entry) =>
          entry.kind === 'item'
            ? [{ item: entry.item }]
            : entry.group.items.map((item) => ({ item, group: entry.group.label })),
        )
      : []),
  ]);

  /** The router has loaded it before this component is drawn, so the top bar does not move. */
  readonly quickSearchComponent: Type<unknown> | null = this.route.snapshot?.data?.['quickSearch'] ?? null;
  readonly quickSearchInputs = computed(() => ({
    navigation: this.quickSearchNavigation(),
    mode: this.consoleMode(),
    canAccessAdministration: this.actionCenterAvailable(),
    canAccessAdminOnly: this.canAccessAdminOnlyAdministration(),
  }));

  /** Key of the admin area whose popover is open (one at a time). */
  readonly openNavGroup = signal<string | null>(null);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  setNavGroupOpen(key: string, open: boolean): void {
    this.openNavGroup.update((current) => (open ? key : current === key ? null : current));
  }

  /** The area tile is active while one of its pages is open. */
  isNavGroupActive(group: FpcSidebarNavGroup<ContributorNavItem>): boolean {
    return fpcSidebarNavGroupActive(group, this.currentUrl());
  }

  /** An admin link is active on any of its `activePaths` (e.g. Providers also on the DNS zones page). */
  isNavLinkActive(item: ContributorNavItem): boolean {
    return contributorNavLinkActive(item, this.currentUrl());
  }

  navGroupHasKey(group: FpcSidebarNavGroup<ContributorNavItem>, navKey: string): boolean {
    return group.items.some((item) => item.navKey === navKey);
  }

  /** Switch the sidebar mode by opening that mode's home page (the mode follows the page). */
  selectMode(mode: ConsoleMode): void {
    this.modePopoverOpen = false;

    if (mode === this.consoleMode()) return;

    void this.router.navigate(CONSOLE_MODE_HOME[mode]);
  }

  private isAccountNavUrl(url: string): boolean {
    const path = url.split(/[?#]/)[0] ?? url;

    return this.allAccountNavItems.some((item) =>
      item.activePaths.some((active) => path === active || path.startsWith(`${active}/`)),
    );
  }
}

/** `/orders/checkout` (any query string or fragment), the page that shows the whole cart. */
export function isCheckoutUrl(url: string): boolean {
  return /\/orders\/checkout\/?$/.test(url.split(/[?#]/)[0] ?? '');
}
