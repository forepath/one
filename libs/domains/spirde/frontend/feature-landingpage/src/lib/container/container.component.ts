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

import { COMPARE_NAV_ITEMS, CLOUD_NAV_ITEMS, type SpirdeNavItem } from './nav-items';

const LOCALE_PREFIXES = new Set(['en', 'de']);

function routePathOf(url: string): string {
  const pathOnly = url.split('?')[0]?.split('#')[0] ?? '';
  const segments = pathOnly.split('/').filter(Boolean);
  const first = segments[0];

  if (first !== undefined && LOCALE_PREFIXES.has(first)) {
    return segments.slice(1).join('/');
  }

  return segments.join('/');
}

function isActive(items: readonly SpirdeNavItem[], path: string): boolean {
  return items.some((item) => item.routerLink === `/${path}`);
}

@Component({
  selector: 'framework-spirde-container',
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
export class SpirdeContainerComponent {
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

  readonly cloudNavItems = CLOUD_NAV_ITEMS;
  readonly compareNavItems = COMPARE_NAV_ITEMS;
  readonly footerCloudItems: readonly SpirdeNavItem[] = [
    ...CLOUD_NAV_ITEMS,
    { label: $localize`:@@featureSpirde-nav-how:How it works`, routerLink: '/how-it-works' },
    { label: $localize`:@@featureSpirde-nav-pricing:Pricing`, routerLink: '/pricing' },
  ];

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

  readonly cloudActive = computed(() => isActive(this.cloudNavItems, routePathOf(this.navUrl() ?? '')));
  readonly compareActive = computed(() => isActive(this.compareNavItems, routePathOf(this.navUrl() ?? '')));

  readonly mobileMenuOpen = signal<boolean>(false);
  readonly cloudNavOpen = signal(false);
  readonly compareNavOpen = signal(false);
  readonly isScrolled = signal<boolean>(false);

  @HostListener('window:scroll')
  onScroll(): void {
    this.isScrolled.set(window.scrollY > 0);
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.set(!this.mobileMenuOpen());
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
    this.cloudNavOpen.set(false);
    this.compareNavOpen.set(false);
  }
}
