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

import { FOREPATH_CONTACT, FOREPATH_SOCIAL_LINKS } from '../forepath-contact.config';
import { FOREPATH_INDUSTRIES } from '../industries/industries';
import { FOREPATH_DISTRIBUTOR_LOGOS, FOREPATH_IT_SERVICES } from '../it-systems/services/it-systems-services';

const FOREPATH_LOCALE_PREFIXES = new Set(['en', 'de']);

function forepathRoutePathFromRouterUrl(url: string): string {
  const pathOnly = url.split('?')[0]?.split('#')[0] ?? '';
  const segments = pathOnly.split('/').filter(Boolean);
  const first = segments[0];

  if (first !== undefined && FOREPATH_LOCALE_PREFIXES.has(first)) {
    return segments.slice(1).join('/');
  }

  return segments.join('/');
}

function isServicesDropdownRoutePath(path: string): boolean {
  return (
    path === 'consulting' ||
    path === 'it-systems' ||
    path.startsWith('it-systems/') ||
    path === 'software-development' ||
    path === 'pricing/estimate'
  );
}

function isIndustriesDropdownRoutePath(path: string): boolean {
  return path.startsWith('industries/');
}

@Component({
  selector: 'framework-forepath-container',
  imports: [
    CommonModule,
    RouterModule,
    FpcButtonComponent,
    FpcDropdownComponent,
    FpcDropdownItemComponent,
    FpcLanguageSwitcherComponent,
    LandingThemeToggleComponent,
    LandingCurrencyToggleComponent,
    SharedHeroMascotComponent,
    LocalizedSiteUrlPipe,
    CookieSettingsLinkComponent,
  ],
  styleUrl: './container.component.scss',
  templateUrl: './container.component.html',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForepathContainerComponent {
  protected readonly localeService = inject(LocaleService);
  /** Footer copyright year, so it never goes stale. */
  protected readonly currentYear = new Date().getFullYear();
  protected readonly contact = FOREPATH_CONTACT;
  protected readonly socialLinks = FOREPATH_SOCIAL_LINKS;
  /** IT domains in the services menu; `fpc-dropdown-item` takes the icon name without the `bi-` prefix. */
  protected readonly itServices = FOREPATH_IT_SERVICES.map((service) => ({
    ...service,
    navIcon: service.icon.replace(/^bi-/, ''),
  }));
  protected readonly distributorLogos = FOREPATH_DISTRIBUTOR_LOGOS;
  /** Industries in the industries menu and the footer, icons without the `bi-` prefix like `itServices`. */
  protected readonly industries = FOREPATH_INDUSTRIES.map((industry) => ({
    ...industry,
    navIcon: industry.icon.replace(/^bi-/, ''),
  }));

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

  readonly servicesDropdownActive = computed(() =>
    isServicesDropdownRoutePath(forepathRoutePathFromRouterUrl(this.navUrl() ?? '')),
  );

  readonly industriesDropdownActive = computed(() =>
    isIndustriesDropdownRoutePath(forepathRoutePathFromRouterUrl(this.navUrl() ?? '')),
  );

  readonly mobileMenuOpen = signal<boolean>(false);
  readonly servicesNavOpen = signal(false);
  readonly industriesNavOpen = signal(false);
  readonly productsNavOpen = signal(false);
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
    this.servicesNavOpen.set(false);
    this.industriesNavOpen.set(false);
    this.productsNavOpen.set(false);
  }
}
