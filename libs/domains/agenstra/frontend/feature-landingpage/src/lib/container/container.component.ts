import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, LOCALE_ID, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import {
  LandingCurrencyToggleComponent,
  LandingThemeToggleComponent,
  SharedHeroMascotComponent,
} from '@forepath/shared/frontend/feature-landingpage';
import {
  FpcButtonComponent,
  FpcDropdownComponent,
  FpcDropdownItemComponent,
  FpcLanguageSwitcherComponent,
  FpcMadeInBadgeComponent,
  type FpcLocaleOption,
} from '@forepath/shared/frontend/ui-components';
import {
  ENVIRONMENT,
  LocaleService,
  type EnvironmentWithLandingAndCommunication,
} from '@forepath/shared/frontend/util-configuration';
import { CookieSettingsLinkComponent } from '@forepath/shared/frontend/util-cookie-consent';
import { LocalizedSiteUrlPipe } from '@forepath/shared/frontend/util-meta';
import { filter, map, startWith } from 'rxjs';

import { PORTAL_COMPARISON_NAV_ITEMS } from '../comparison/shared/misc/comparison-nav.items';

const PORTAL_LOCALE_PREFIXES = new Set(['en', 'de']);

/**
 * Path after optional /en or /de prefix, without leading slash (e.g. "", "agentctx", "compare/devin").
 */
function portalRoutePathFromRouterUrl(url: string): string {
  const pathOnly = url.split('?')[0]?.split('#')[0] ?? '';
  const segments = pathOnly.split('/').filter(Boolean);
  const first = segments[0];

  if (first !== undefined && PORTAL_LOCALE_PREFIXES.has(first)) {
    return segments.slice(1).join('/');
  }

  return segments.join('/');
}

function isProductDropdownRoutePath(path: string): boolean {
  return path === '' || path === 'agentctx' || path === 'desktop' || path === 'cloud';
}

function isComparisonDropdownRoutePath(path: string): boolean {
  return path === 'compare' || path.startsWith('compare/');
}

@Component({
  selector: 'framework-portal-container',
  imports: [
    LocalizedSiteUrlPipe,
    CommonModule,
    RouterModule,
    FpcButtonComponent,
    FpcDropdownComponent,
    FpcDropdownItemComponent,
    FpcLanguageSwitcherComponent,
    FpcMadeInBadgeComponent,
    LandingThemeToggleComponent,
    LandingCurrencyToggleComponent,
    SharedHeroMascotComponent,
    CookieSettingsLinkComponent,
  ],
  styleUrl: './container.component.scss',
  templateUrl: './container.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalContainerComponent {
  protected readonly localeService = inject(LocaleService);
  /** Footer copyright year, so it never goes stale. */
  protected readonly currentYear = new Date().getFullYear();

  private readonly environment = inject<EnvironmentWithLandingAndCommunication>(ENVIRONMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly router = inject(Router);

  readonly portalUrl = this.environment.application.production
    ? `${this.environment.landing.urls.portal}/${this.locale}`
    : this.environment.landing.urls.portal;

  readonly withdrawalUrl = this.environment.application.production
    ? `${this.environment.landing.urls.portal}/${this.locale}/withdrawal`
    : `${this.environment.landing.urls.portal}/withdrawal`;

  readonly statusUrl = this.environment.cookieConsent.urls.status;

  readonly comparisonNavItems = PORTAL_COMPARISON_NAV_ITEMS;

  /** Footer locale links; recomputed per navigation so the switch keeps the current route. */
  readonly footerLocales = computed<readonly FpcLocaleOption[]>(() => {
    this.navUrl();

    return this.localeService.getAvailableLocales().map((locale) => ({
      ...locale,
      href: this.localeService.getLanguageSwitchUrl(locale.code),
    }));
  });

  private readonly navUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly productDropdownActive = computed(() =>
    isProductDropdownRoutePath(portalRoutePathFromRouterUrl(this.navUrl() ?? '')),
  );

  readonly comparisonDropdownActive = computed(() =>
    isComparisonDropdownRoutePath(portalRoutePathFromRouterUrl(this.navUrl() ?? '')),
  );

  /**
   * Mobile menu visibility
   */
  readonly mobileMenuOpen = signal<boolean>(false);
  readonly productNavOpen = signal(false);
  readonly comparisonNavOpen = signal(false);

  /**
   * True when the user has scrolled the page
   */
  readonly isScrolled = signal<boolean>(false);

  /**
   * Check if the user has scrolled the page
   */
  @HostListener('window:scroll')
  onScroll(): void {
    this.isScrolled.set(window.scrollY > 0);
  }

  /**
   * Toggle mobile menu
   */
  toggleMobileMenu(): void {
    this.mobileMenuOpen.set(!this.mobileMenuOpen());
  }

  /**
   * Close mobile menu
   */
  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
    this.productNavOpen.set(false);
    this.comparisonNavOpen.set(false);
  }
}
