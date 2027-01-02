import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type Type,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive } from '@angular/router';
import {
  CONSOLE_FRAME_HOST,
  type ConsoleMode,
  type ConsoleNavItem,
} from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { AdminUpdatesFacade } from '@forepath/shared/frontend/data-access-updates';
import {
  FpcNotificationIndicatorComponent,
  FpcSidebarComponent,
  fpcSidebarNavGroupActive,
  type FpcSidebarNavGroup,
  FpcSidebarPopoverComponent,
} from '@forepath/shared/frontend/ui-components';
import { map } from 'rxjs';

import { isNavItemActive } from '../../utils/sidebar-navigation.utils';
import { FrameUrlStore } from '../console-frame/frame-url.store';

import { NavigationStore } from './navigation.store';

/** Pages of the open mode, with the account and the switch between the modes at the bottom. */
@Component({
  selector: 'framework-console-sidebar',
  standalone: true,
  imports: [
    NgComponentOutlet,
    RouterLink,
    RouterLinkActive,
    FpcNotificationIndicatorComponent,
    FpcSidebarComponent,
    FpcSidebarPopoverComponent,
  ],
  templateUrl: './console-sidebar.component.html',
  styleUrl: './console-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleSidebarComponent {
  readonly customerAreas = input.required<Type<unknown>>();

  private readonly sidebar = viewChild.required(FpcSidebarComponent);
  private readonly authentication = inject(AuthenticationFacade);
  private readonly location = inject(FrameUrlStore);

  /** Space that the sidebar takes, collapsed or expanded. */
  readonly width = computed(() => this.sidebar().layoutWidth());

  protected readonly sidebarLabel = $localize`:@@platform-sidebarAriaLabel:Main navigation`;
  protected readonly collapseLabel = $localize`:@@platform-sidebarCollapse:Collapse sidebar`;
  protected readonly expandLabel = $localize`:@@platform-sidebarExpand:Expand sidebar`;
  protected readonly modeLabel = $localize`:@@platform-mode:Mode`;
  protected readonly modeTitle = $localize`:@@platform-modeTitle:Switch between user and admin mode`;
  protected readonly modes: { mode: ConsoleMode; icon: string; label: string; title: string }[] = [
    {
      mode: 'user',
      icon: 'bi-person',
      label: $localize`:@@platform-modeUser:User`,
      title: $localize`:@@platform-modeUserTitle:User mode: plans, invoices and offers`,
    },
    {
      mode: 'admin',
      icon: 'bi-person-gear',
      label: $localize`:@@platform-modeAdmin:Admin`,
      title: $localize`:@@platform-modeAdminTitle:Admin mode: tenant overview and administration`,
    },
  ];

  protected readonly navigation = inject(NavigationStore);
  protected readonly hasOpenOffers = inject(CONSOLE_FRAME_HOST).hasOpenOffers;
  protected readonly hasPassword = inject(IDENTITY_AUTH_ENVIRONMENT).authentication.type === 'users';
  protected readonly isSignedIn = toSignal(this.authentication.isAuthenticated$, { initialValue: false });
  protected readonly needsUpdates = toSignal(inject(AdminUpdatesFacade).hasAttention$, { initialValue: false });
  /** Until an authenticator app, a security key or a passkey is set up. */
  protected readonly needsSecondFactor = toSignal(
    this.authentication.twoFactorStatus$.pipe(
      map((status) => status != null && !status.totpEnabled && !status.webauthnEnabled),
    ),
    { initialValue: false },
  );
  /** Only one group is open at a time. */
  protected readonly openGroup = signal<string | null>(null);
  protected isAccountOpen = false;
  protected isModeOpen = false;

  protected changeGroup(key: string, isOpen: boolean): void {
    this.openGroup.update((current) => {
      if (isOpen) return key;

      return current === key ? null : current;
    });
  }

  protected isGroupActive(group: FpcSidebarNavGroup<ConsoleNavItem>): boolean {
    return fpcSidebarNavGroupActive(group, this.location.url());
  }

  protected isActive(item: ConsoleNavItem): boolean {
    return isNavItemActive(item, this.location.url());
  }

  protected hasUpdates(group: FpcSidebarNavGroup<ConsoleNavItem>): boolean {
    return group.items.some(({ navKey }) => navKey === 'updates');
  }

  protected selectMode(mode: ConsoleMode): void {
    this.isModeOpen = false;
    this.navigation.openMode(mode);
  }
}
