import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterOutlet } from '@angular/router';
import { ENVIRONMENT, LocaleService } from '@forepath/decabill/frontend/util-configuration';
import {
  CONSOLE_FRAME_HOST,
  type ConsoleFrameParts,
  NOTIFICATION_PREFERENCES,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  AuthenticationFacade,
  IdentityLegalBarComponent,
  IdentityLogoutConfirmModalComponent,
} from '@forepath/identity/frontend';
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
  FpcButtonComponent,
  FpcLanguageSwitcherComponent,
  FpcLoadingOverlayComponent,
  FpcSectionContainerComponent,
  FpcThemeSwitcherComponent,
  FpcTopBarComponent,
} from '@forepath/shared/frontend/ui-components';
import { StandaloneLoadingService } from '@forepath/shared/frontend/util-loading-indicator';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { map } from 'rxjs';

import { hasSidebar } from '../../utils/frame-url.utils';
import { ConsoleSidebarComponent } from '../console-sidebar/console-sidebar.component';
import { NavigationStore } from '../console-sidebar/navigation.store';
import { NumberChipComponent } from '../number-chip/number-chip.component';

import { FrameSessionStore } from './frame-session.store';
import { FrameUrlStore } from './frame-url.store';
import { SidePanelsStore } from './side-panels.store';

/** Top bar, sidebar and panels around every page of the console. */
@Component({
  selector: 'framework-billing-console-container',
  standalone: true,
  imports: [
    NgComponentOutlet,
    RouterOutlet,
    IdentityLegalBarComponent,
    IdentityLogoutConfirmModalComponent,
    FpcButtonComponent,
    FpcLanguageSwitcherComponent,
    FpcLoadingOverlayComponent,
    FpcSectionContainerComponent,
    FpcThemeSwitcherComponent,
    FpcTopBarComponent,
    ActionCenterPanelComponent,
    ActionCenterToggleComponent,
    NotificationCenterPanelComponent,
    NotificationCenterToggleComponent,
    NotificationToastHostComponent,
    ConsoleSidebarComponent,
    NumberChipComponent,
  ],
  providers: [FrameUrlStore, NavigationStore, FrameSessionStore, SidePanelsStore],
  templateUrl: './console-frame.component.html',
  styleUrl: './console-frame.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ConsoleFrameComponent {
  protected readonly notificationPreferences = inject(NOTIFICATION_PREFERENCES, { optional: true });
  protected readonly logoutLabel = $localize`:@@platform-logout:Logout`;
  protected readonly languageLabel = $localize`:@@platform-languageSwitcherAriaLabel:Select language`;
  protected readonly darkModeLabel = $localize`:@@platform-toggleDarkMode:Toggle dark mode`;
  protected readonly loadingFileLabel = $localize`:@@platform-loadingFile:Loading file...`;

  private readonly authentication = inject(AuthenticationFacade);
  private readonly host = inject(CONSOLE_FRAME_HOST);
  private readonly loading = inject(StandaloneLoadingService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(FrameUrlStore);
  private readonly sidebar = viewChild(ConsoleSidebarComponent);

  protected readonly navigation = inject(NavigationStore);
  protected readonly panels = inject(SidePanelsStore);
  protected readonly theme = inject(ThemeService);
  protected readonly locales = inject(LocaleService);
  protected readonly productName = inject(ENVIRONMENT).application.productName;
  /** The router has loaded them before the frame is drawn, so nothing moves. */
  protected readonly parts: ConsoleFrameParts = this.route.snapshot.data['frameParts'];
  protected readonly logoutDialog = viewChild.required(IdentityLogoutConfirmModalComponent);

  protected readonly isSignedIn = toSignal(this.authentication.isAuthenticated$, { initialValue: false });
  protected readonly isSidebarShown = computed(() => hasSidebar(this.location.url()));
  /** The address asks for a single file without the rest of the console. */
  protected readonly isFileOnly = toSignal(this.route.queryParams.pipe(map((params) => !!params['standalone'])), {
    initialValue: false,
  });
  protected readonly isFileLoading = this.loading.isLoading;
  /** The panels on the right never cover the sidebar. */
  protected readonly sidebarInset = computed(() => this.sidebar()?.width() ?? '0px');
  protected readonly number = computed(() =>
    this.navigation.mode() === 'admin' ? this.host.employeeNumber() : this.host.customerNumber(),
  );
  protected readonly quickSearchInputs = computed(() => ({
    navigation: this.navigation.searchEntries(),
    mode: this.navigation.mode(),
    canAccessAdministration: this.navigation.mayAdministrate(),
    canAccessAdminOnly: this.navigation.isFullAdmin(),
  }));

  constructor() {
    // Starts with the frame, before its parts ask for something.
    inject(FrameSessionStore);
    effect(() => this.loading.setLoading(this.isFileOnly()));
  }

  /** Every language is a build of its own, so the page has to be loaded again. */
  protected openLanguage(language: string | null): void {
    if (language) window.location.href = this.locales.getLanguageSwitchUrl(language);
  }

  protected logout({ invalidateAllSessions }: { invalidateAllSessions: boolean }): void {
    this.authentication.logout(invalidateAllSessions);
  }
}
