import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import {
  CONSOLE_FRAME_HOST,
  type ConsoleNavItem,
  type NavigationPart,
} from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { ActionCenterFacade } from '@forepath/shared/frontend/data-access-action-center';
import { NotificationCenterFacade } from '@forepath/shared/frontend/data-access-notification-center';
import { AdminUpdatesFacade } from '@forepath/shared/frontend/data-access-updates';
import { BehaviorSubject, Subject } from 'rxjs';

import { FrameUrlStore } from '../components/console-frame/frame-url.store';

export const navItem = (path: string, navKey?: string): ConsoleNavItem => ({
  routerLink: [path],
  activePaths: [path],
  icon: 'bi-star',
  label: path,
  title: path,
  navKey,
});

const PARTS: NavigationPart[] = [
  {
    customer: [
      { position: 10, item: navItem('/dashboard', 'dashboard') },
      { position: 20, item: navItem('/offers', 'offers') },
    ],
    admin: [
      { group: 'overview', position: 10, item: navItem('/administration/overview') },
      { group: 'system', position: 10, item: navItem('/users') },
      { group: 'system', position: 20, item: navItem('/updates', 'updates') },
    ],
    account: [
      { position: 10, item: navItem('/settings/security', 'security'), isVisible: ({ hasPassword }) => hasPassword },
      { position: 20, item: navItem('/cloud-accounts', 'cloud-accounts'), isCustomerPage: true },
    ],
  },
];

/** What a test can change or look at. */
export interface FrameTest {
  isSignedIn$: BehaviorSubject<boolean>;
  mayAdministrate$: BehaviorSubject<boolean>;
  isCartOpen$: BehaviorSubject<boolean>;
  areTasksOpen$: BehaviorSubject<boolean>;
  areNotificationsOpen$: BehaviorSubject<boolean>;
  router: { url: string; navigated: boolean; events: Subject<unknown>; navigate: jest.Mock };
  authentication: Record<'checkAuthentication' | 'loadTwoFactorStatus' | 'logout', jest.Mock> & {
    twoFactorStatus$: BehaviorSubject<{ totpEnabled: boolean; webauthnEnabled: boolean }>;
  };
  host: Record<
    | 'closeCart'
    | 'openSession'
    | 'closeSession'
    | 'disconnect'
    | 'openAdministration'
    | 'loadEmployee'
    | 'clearEmployee',
    jest.Mock
  > & {
    functions: WritableSignal<{
      areGlobalViewsAllowed: boolean;
      isDatevExportEnabled: boolean;
      isAccountingEnabled: boolean;
    }>;
    hasOpenOffers: WritableSignal<boolean>;
  };
  actionCenter: Record<'connect' | 'disconnect' | 'setPanelOpen', jest.Mock>;
  notificationCenter: Record<'connect' | 'disconnect' | 'setPanelOpen', jest.Mock>;
  updates: { hasAttention$: BehaviorSubject<boolean>; loadStatus: jest.Mock };
  openPage(url: string): void;
}

/** Everything around the frame, without a server. Somebody is signed in as a customer with the role `user`. */
export function createFrameTest({ signInType = 'users', hasRealRouter = false } = {}): FrameTest {
  const isSignedIn$ = new BehaviorSubject(true);
  const mayAdministrate$ = new BehaviorSubject(false);
  const isCartOpen$ = new BehaviorSubject(false);
  const areTasksOpen$ = new BehaviorSubject(false);
  const areNotificationsOpen$ = new BehaviorSubject(false);
  const events = new Subject<unknown>();
  const router = { url: '/dashboard', navigated: true, events, navigate: jest.fn() };
  const authentication = {
    isAuthenticated$: isSignedIn$,
    canAccessBillingAdministration$: mayAdministrate$,
    canAccessAdminOnlyAdministration$: mayAdministrate$,
    twoFactorStatus$: new BehaviorSubject({ totpEnabled: false, webauthnEnabled: false }),
    checkAuthentication: jest.fn(),
    loadTwoFactorStatus: jest.fn(),
    logout: jest.fn(),
  };
  const host = {
    listNavigation: () => PARTS,
    functions: signal({ areGlobalViewsAllowed: false, isDatevExportEnabled: false, isAccountingEnabled: false }),
    contributorItems: {
      customer: [navItem('/old')],
      modules: signal([navItem('/addons/samples')]),
      admin: signal([navItem('/administration/extensions/samples')]),
    },
    customerNumber: signal('K-1'),
    employeeNumber: signal('E-1'),
    hasOpenOffers: signal(true),
    isCartOpen$,
    closeCart: jest.fn(),
    openSession: jest.fn(),
    closeSession: jest.fn(),
    disconnect: jest.fn(),
    openAdministration: jest.fn(),
    loadEmployee: jest.fn(),
    clearEmployee: jest.fn(),
  };
  const actionCenter = {
    panelOpen$: areTasksOpen$,
    connect: jest.fn(),
    disconnect: jest.fn(),
    setPanelOpen: jest.fn(),
  };
  const notificationCenter = {
    panelOpen$: areNotificationsOpen$,
    connect: jest.fn(),
    disconnect: jest.fn(),
    setPanelOpen: jest.fn(),
  };
  const updates = { hasAttention$: new BehaviorSubject(true), loadStatus: jest.fn() };
  const openPage = (url: string): void => {
    router.url = url;
    events.next(new NavigationEnd(1, url, url));
  };

  TestBed.configureTestingModule({
    providers: [
      FrameUrlStore,
      { provide: CONSOLE_FRAME_HOST, useValue: host },
      ...(hasRealRouter ? [] : [{ provide: Router, useValue: router }]),
      { provide: AuthenticationFacade, useValue: authentication },
      { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: { authentication: { type: signInType } } },
      { provide: ActionCenterFacade, useValue: actionCenter },
      { provide: NotificationCenterFacade, useValue: notificationCenter },
      { provide: AdminUpdatesFacade, useValue: updates },
    ],
  });

  return {
    isSignedIn$,
    mayAdministrate$,
    isCartOpen$,
    areTasksOpen$,
    areNotificationsOpen$,
    router,
    authentication,
    host,
    actionCenter,
    notificationCenter,
    updates,
    openPage,
  };
}
