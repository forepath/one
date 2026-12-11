import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  type EnvironmentProviders,
  inject,
  Injectable,
  LOCALE_ID,
  makeEnvironmentProviders,
  PLATFORM_ID,
  provideAppInitializer,
} from '@angular/core';
import { SUPPORTED_LOCALES } from '@forepath/shared/frontend/util-configuration';
import {
  DOCS_PAGE_LOCALES,
  type DocsPageLocalesManifest,
  parseDocsPageLocalesManifest,
  resolveDocsFallbackLocale,
} from '@forepath/shared/frontend/util-docs-parser';
import { resolveActiveLocale } from '@forepath/shared/frontend/util-meta';
import { catchError, firstValueFrom, map, of, timeout } from 'rxjs';

/** Generated page locale manifest, next to the per-locale navigation and search index. */
export const DOCS_PAGE_LOCALES_URL = '/assets/docs/pages.json';

/**
 * Locale of the docs content (`docs/<root>/<locale>/`) and which locales each page exists in. The locale comes from
 * the locale build's `<base href="/de/">` (per bundle, also during on-demand SSR where `LOCALE_ID` is global), then
 * `LOCALE_ID`, then the build's first locale; it is always one of the build locales, never request input.
 */
@Injectable({ providedIn: 'root' })
export class DocsLocaleService {
  private readonly document = inject(DOCUMENT);
  private readonly localeId = inject(LOCALE_ID);
  private readonly supportedLocales = inject(SUPPORTED_LOCALES);
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  private manifest: DocsPageLocalesManifest | null = inject(DOCS_PAGE_LOCALES, { optional: true }) ?? null;
  private loading: Promise<void> | null = null;

  /** Content locale of this bundle (`en`, `de`). */
  readonly locale = this.resolveLocale();

  /** Source locale every page exists in (the manifest's, else the build's first locale). */
  get sourceLocale(): string {
    return this.manifest?.sourceLocale ?? this.supportedLocales[0] ?? this.locale;
  }

  /** Loads the page locale manifest in the browser (SSR gets it from the server); never fails. */
  init(): Promise<void> {
    if (this.manifest || !isPlatformBrowser(this.platformId)) {
      return Promise.resolve();
    }

    // One request, however often init() is called (app initializer, specs).
    this.loading ??= firstValueFrom(
      this.http.get<unknown>(DOCS_PAGE_LOCALES_URL).pipe(
        timeout(10000),
        map((raw) => parseDocsPageLocalesManifest(raw)),
        catchError(() => of(null)),
      ),
    ).then((manifest) => {
      this.manifest = manifest;
    });

    return this.loading;
  }

  /** `true` once the manifest is known (otherwise every check below answers permissively). */
  hasManifest(): boolean {
    return this.manifest !== null;
  }

  /** Locales a page (`/docs/...`) exists in; `null` when unknown (no manifest or no such page). */
  localesOf(path: string): readonly string[] | null {
    return this.manifest?.pages[path] ?? null;
  }

  /** `true` when the page exists in some locale (or when no manifest is loaded). */
  pageExists(path: string): boolean {
    return this.manifest === null || path in this.manifest.pages;
  }

  /** Locale to redirect to when the page has no content in this bundle's locale, else `null`. */
  fallbackLocaleFor(path: string): string | null {
    return resolveDocsFallbackLocale(this.manifest, path, this.locale);
  }

  private resolveLocale(): string {
    const known = this.supportedLocales;

    return (
      resolveActiveLocale(this.document, this.localeId, known) ??
      (known.length ? known[0] : this.localeId.toLowerCase().split('-')[0])
    );
  }
}

/** Loads the docs page locale manifest before the first navigation (canonical alternates and fallbacks need it). */
export function provideDocsPageLocales(): EnvironmentProviders {
  return makeEnvironmentProviders([provideAppInitializer(() => inject(DocsLocaleService).init())]);
}
