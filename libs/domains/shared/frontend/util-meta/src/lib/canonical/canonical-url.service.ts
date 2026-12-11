import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  type EnvironmentProviders,
  inject,
  Injectable,
  InjectionToken,
  LOCALE_ID,
  makeEnvironmentProviders,
  PLATFORM_ID,
  provideEnvironmentInitializer,
} from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { type ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';
import { filter } from 'rxjs';

import {
  buildCanonicalUrl,
  buildHreflangAlternates,
  isIndexableRobots,
  normalizeCanonicalOrigin,
} from './canonical-url.util';

/** Route `data` keys read by {@link CanonicalUrlService}. */
export interface CanonicalRouteData {
  /** `false`: the page gets no canonical, no hreflang alternates and no `og:url`. */
  canonical?: false;
  /** Robots directive for the page (`index, follow`, `noindex, nofollow`, …); overrides the app default. */
  robots?: string;
}

/** Route data of a page that search engines may index (public console entry points). */
export const INDEXABLE_ROUTE_DATA: CanonicalRouteData = { robots: 'index, follow' };

export interface CanonicalUrlConfig {
  /**
   * Public origin of the site (`https://agenstra.com`), or `runtime` for self-hostable apps: the browser's own
   * origin. `runtime` never emits during server rendering, where the origin would come from the Host header.
   */
  origin: string | 'runtime';
  /** Prefix URLs with the active locale (`/en/…`); the production builds serve every locale under its prefix. */
  localized: boolean;
  /**
   * Maps the router path (without query or fragment) to the canonical path; `null` drops the canonical. Defaults to
   * the router path itself.
   */
  resolvePath?: (routerPath: string) => string | null;
  /**
   * Robots directive the service sets on every page without a `robots` route data entry. Unset: the service
   * leaves the robots meta tag to the pages.
   */
  defaultRobots?: string;
  /** Emit hreflang alternates only on pages whose robots directive allows indexing. Default `false`. */
  alternatesOnlyWhenIndexable?: boolean;
}

export const CANONICAL_URL_CONFIG = new InjectionToken<CanonicalUrlConfig>('CANONICAL_URL_CONFIG');

const CANONICAL_SELECTOR = 'link[rel="canonical"]';
const ALTERNATE_SELECTOR = 'link[rel="alternate"][hreflang]';
const OG_URL_SELECTOR = 'property="og:url"';
const ROBOTS_SELECTOR = 'name="robots"';

/**
 * Owns the URL identity tags of every page: `<link rel="canonical">`, the hreflang alternates and `og:url`, plus the
 * robots directive where the app or the route declares one. Recomputed after every navigation from the URL after
 * redirects, so redirect and catch-all routes canonicalize to their target.
 */
@Injectable({ providedIn: 'root' })
export class CanonicalUrlService {
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly localeId = inject(LOCALE_ID);
  private readonly supportedLocales = inject(SUPPORTED_LOCALES);
  private readonly config = inject(CANONICAL_URL_CONFIG, { optional: true });
  private initialized = false;

  /** Subscribes to navigations once; called by {@link provideCanonicalUrl}. */
  init(): void {
    if (this.initialized || !this.config) {
      return;
    }

    this.initialized = true;
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.apply(event.urlAfterRedirects));
  }

  /** The canonical URL for a router path under the current config, `null` when there is none. */
  resolveCanonicalUrl(routerPath: string): string | null {
    const origin = this.resolveOrigin();

    if (!origin || !this.config) {
      return null;
    }

    const path = this.resolvePath(routerPath);

    if (path === null) {
      return null;
    }

    return buildCanonicalUrl({
      origin,
      path,
      locale: this.activeLocale(),
      supportedLocales: this.knownLocales(),
    });
  }

  /**
   * Removes canonical, alternates and `og:url` for the current page (e.g. a docs path that has no content). The next
   * navigation restores them.
   */
  suppress(): void {
    this.removeIdentityTags();
  }

  private apply(url: string): void {
    const data = this.collectRouteData();
    const robots = data.robots ?? this.config?.defaultRobots;

    if (robots) {
      this.meta.updateTag({ name: 'robots', content: robots }, ROBOTS_SELECTOR);
    }

    const canonicalUrl = data.canonical === false ? null : this.resolveCanonicalUrl(url);

    if (!canonicalUrl) {
      this.removeIdentityTags();

      return;
    }

    this.upsertLink(CANONICAL_SELECTOR, { rel: 'canonical', href: canonicalUrl });
    this.meta.updateTag({ property: 'og:url', content: canonicalUrl }, OG_URL_SELECTOR);
    this.applyAlternates(url, robots);
  }

  private applyAlternates(url: string, robots: string | undefined): void {
    this.removeAll(ALTERNATE_SELECTOR);

    const origin = this.resolveOrigin();
    const path = this.resolvePath(url);

    if (!origin || path === null || !this.config?.localized) {
      return;
    }

    if (this.config.alternatesOnlyWhenIndexable && !isIndexableRobots(robots)) {
      return;
    }

    const head = this.document.head;

    for (const alternate of buildHreflangAlternates(origin, path, this.knownLocales())) {
      const link = this.document.createElement('link');

      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', alternate.hreflang);
      link.setAttribute('href', alternate.href);
      head.appendChild(link);
    }
  }

  private resolveOrigin(): string | null {
    if (!this.config) {
      return null;
    }

    if (this.config.origin !== 'runtime') {
      return normalizeCanonicalOrigin(this.config.origin);
    }

    // Self-hosted apps: only the browser knows the public origin. During SSR it would come from the Host header.
    if (!isPlatformBrowser(this.platformId)) {
      return null;
    }

    return normalizeCanonicalOrigin(this.document.location?.origin);
  }

  private resolvePath(url: string): string | null {
    const routerPath = (url || '/').split(/[?#]/)[0] || '/';

    return this.config?.resolvePath ? this.config.resolvePath(routerPath) : routerPath;
  }

  private activeLocale(): string | null {
    if (!this.config?.localized) {
      return null;
    }

    const known = this.knownLocales();
    // The locale build's `<base href="/de/">` first: the servers route by that prefix, and it is per bundle. LOCALE_ID
    // is not during on-demand SSR, where every locale bundle runs in one process and `$localize.locale` is global.
    const baseSegment = (this.document.querySelector('base')?.getAttribute('href') ?? '')
      .split('/')
      .filter(Boolean)[0]
      ?.toLowerCase();

    if (baseSegment && known.includes(baseSegment)) {
      return baseSegment;
    }

    const locale = this.localeId.toLowerCase();

    if (known.includes(locale)) {
      return locale;
    }

    const language = locale.split('-')[0];

    return known.includes(language) ? language : null;
  }

  /** Build locales; the active locale alone when the build does not declare them. */
  private knownLocales(): readonly string[] {
    return this.supportedLocales.length ? this.supportedLocales : [this.localeId.toLowerCase().split('-')[0]];
  }

  /** Route data along the primary route chain, deeper routes winning (independent of `paramsInheritanceStrategy`). */
  private collectRouteData(): CanonicalRouteData {
    const data: CanonicalRouteData = {};
    let snapshot: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;

    while (snapshot) {
      const routeData = snapshot.data as CanonicalRouteData;

      if (routeData.canonical === false) {
        data.canonical = false;
      }

      if (typeof routeData.robots === 'string') {
        data.robots = routeData.robots;
      }

      snapshot = snapshot.firstChild;
    }

    return data;
  }

  private upsertLink(selector: string, attributes: Record<string, string>): void {
    const existing = Array.from(this.document.head.querySelectorAll(selector));
    const link = (existing.shift() as HTMLLinkElement | undefined) ?? this.document.createElement('link');

    for (const duplicate of existing) {
      duplicate.remove();
    }

    for (const [name, value] of Object.entries(attributes)) {
      link.setAttribute(name, value);
    }

    if (!link.parentNode) {
      this.document.head.appendChild(link);
    }
  }

  private removeIdentityTags(): void {
    this.removeAll(CANONICAL_SELECTOR);
    this.removeAll(ALTERNATE_SELECTOR);
    this.meta.removeTag(OG_URL_SELECTOR);
  }

  private removeAll(selector: string): void {
    for (const element of Array.from(this.document.head.querySelectorAll(selector))) {
      element.remove();
    }
  }
}

/**
 * Registers {@link CanonicalUrlService} for the app. The factory runs in an injection context, so it can read the
 * environment (`inject(ENVIRONMENT)`).
 */
export function provideCanonicalUrl(configFactory: () => CanonicalUrlConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: CANONICAL_URL_CONFIG, useFactory: configFactory },
    provideEnvironmentInitializer(() => inject(CanonicalUrlService).init()),
  ]);
}

/** Robots directive of console pages without {@link INDEXABLE_ROUTE_DATA}. */
export const CONSOLE_DEFAULT_ROBOTS = 'noindex, nofollow';

/**
 * Canonical setup of the self-hostable consoles: the browser's own origin, every page `noindex, nofollow` unless its
 * route carries {@link INDEXABLE_ROUTE_DATA} (sign-in, registration, public withdrawal), hreflang only on those.
 */
export function provideConsoleCanonicalUrl(localized: boolean): EnvironmentProviders {
  return provideCanonicalUrl(() => ({
    origin: 'runtime',
    localized,
    defaultRobots: CONSOLE_DEFAULT_ROBOTS,
    alternatesOnlyWhenIndexable: true,
  }));
}
