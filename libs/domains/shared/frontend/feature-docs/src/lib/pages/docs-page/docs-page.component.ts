import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  Component,
  DestroyRef,
  effect,
  inject,
  OnInit,
  PLATFORM_ID,
  RESPONSE_INIT,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, Router, RouterModule } from '@angular/router';
import {
  SharedHeroMascotComponent,
  type SharedHeroMascotBrand,
} from '@forepath/shared/frontend/feature-landingpage/branding';
import { FpcAlertComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';
import { ENVIRONMENT, type EnvironmentWithDocs } from '@forepath/shared/frontend/util-configuration';
import {
  DOCS_SSR_PAGE_INDEX,
  DocMetadata,
  type DocsPageSummary,
  NavigationNode,
} from '@forepath/shared/frontend/util-docs-parser';
import {
  addPageMetaTags,
  applySocialPreviewMeta,
  CanonicalUrlService,
  createDocsPageDynamicMetaTagStubs,
  formatAgenstraMetaDescription,
  formatProductMetaTitle,
  removePageMetaTags,
} from '@forepath/shared/frontend/util-meta';
import { catchError, EMPTY, filter, map, Observable, of, startWith, switchMap } from 'rxjs';

import {
  DocsBreadcrumbsComponent,
  DocsContentComponent,
  DocsLegalLinksComponent,
  DocsTableOfContentsComponent,
} from '../../components';
import { DocsContentService, DocsLocaleService, DocsNavigationService } from '../../services';
import { normalizeDocsRoutePath } from '../../utils/docs-route-path';
import { getDocsMetaDescriptionFallback, getDocsMetaKeywords } from '../../utils/docs-seo-metadata';

const DOCS_ROBOTS_INDEXABLE = 'index, follow';
const DOCS_ROBOTS_NOT_FOUND = 'noindex, follow';
/** The docs serve one product each; its brand character, when it has one. */
const DOCS_MASCOT_BRANDS: Record<string, SharedHeroMascotBrand> = {
  agenstra: 'agenstra',
  decabill: 'decabill',
  forepath: 'forepath',
  spirde: 'spirde',
};

@Component({
  selector: 'framework-docs-page',
  imports: [
    SharedHeroMascotComponent,
    CommonModule,
    RouterModule,
    DocsBreadcrumbsComponent,
    DocsContentComponent,
    DocsLegalLinksComponent,
    DocsTableOfContentsComponent,
    FpcSpinnerComponent,
    FpcAlertComponent,
  ],
  templateUrl: './docs-page.component.html',
  styleUrl: './docs-page.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
})
export class DocsPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly contentService = inject(DocsContentService);
  private readonly navigationService = inject(DocsNavigationService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly environment = inject<EnvironmentWithDocs>(ENVIRONMENT);
  private readonly canonicalUrl = inject(CanonicalUrlService);
  private readonly docsLocale = inject(DocsLocaleService);
  private readonly document = inject(DOCUMENT);
  /** Server rendering only: titles and summaries from the generated index (no page content load during SSR). */
  private readonly ssrPageIndex = inject(DOCS_SSR_PAGE_INDEX, { optional: true });
  /** Server rendering only (`null` in the browser and during prerendering): status of the response. */
  private readonly responseInit = inject(RESPONSE_INIT, { optional: true });
  protected readonly mascotBrand = DOCS_MASCOT_BRANDS[this.environment.application.productName.toLowerCase()] ?? null;

  private get contentRoot(): string {
    return this.environment.docs.contentRoot;
  }

  private buildPageTitle(pageName: string): string {
    return formatProductMetaTitle(pageName, this.environment.application.productName);
  }

  private get metaDescriptionFallback(): string {
    return getDocsMetaDescriptionFallback(this.contentRoot);
  }

  private get docsStaticMetaTags() {
    return [
      {
        name: 'keywords',
        content: getDocsMetaKeywords(this.contentRoot),
      },
      { name: 'author', content: 'IPvX UG (haftungsbeschränkt)' },
      { name: 'robots', content: DOCS_ROBOTS_INDEXABLE },
    ];
  }

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Update active path whenever currentPath changes
    effect(() => {
      const path = this.currentPath();

      this.navigationService.setActivePath(path || '/docs');
    });

    // Runs after every docs navigation (currentPath), after CanonicalUrlService has set the route's canonical.
    effect(() => {
      const path = this.currentPath();
      // Server rendering: title and summary from the generated index; a path missing from it has no page.
      const ssrSummary = this.ssrPageIndex ? (this.ssrPageIndex.get(path) ?? null) : null;
      const notFound = this.notFound() || (this.ssrPageIndex !== null && ssrSummary === null);

      this.applyPageMeta(this.metadata() ?? ssrSummary, notFound);
    });
  }

  /**
   * Current documentation metadata
   */
  readonly metadata = signal<DocMetadata | null>(null);

  /** The path has no documentation page: no canonical, `noindex`. */
  private readonly notFound = signal(false);

  /**
   * Navigation nodes
   */
  readonly navigationNodes = toSignal(this.navigationService.loadNavigation(), {
    initialValue: [] as NavigationNode[],
  });

  /**
   * Loading state
   */
  readonly loading = signal<boolean>(true);

  /**
   * Error state
   */
  readonly error = signal<string | null>(null);

  /**
   * Current path from route (reactive)
   * Converts route paths (/agenstra/... or /framework/...) to navigation paths (/docs/...)
   */
  readonly currentPath = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => normalizeDocsRoutePath(this.router.url, this.contentRoot)),
      startWith(normalizeDocsRoutePath(this.router.url, this.contentRoot)),
    ),
    {
      initialValue: '/docs',
    },
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(addPageMetaTags(this.metaService, this.docsStaticMetaTags));
    this.destroyRef.onDestroy(() =>
      removePageMetaTags(
        this.metaService,
        createDocsPageDynamicMetaTagStubs({
          imageUrl: this.environment.socialPreview.urls.image,
          siteName: this.environment.application.productName,
        }),
      ),
    );

    // During SSR, skip content loading to avoid loops and timeout issues; content is loaded on the client side.
    // Title, description and canonical still come from the generated index, so crawlers get them without JS.
    if (!isPlatformBrowser(this.platformId)) {
      this.loading.set(false);
      this.error.set(null);

      return;
    }

    // Load content based on route
    // For wildcard routes (**), use the full URL path
    this.route.url
      .pipe(
        map((url) => {
          // Get the full path from URL segments
          // For wildcard route, this will include all segments
          let path = url
            .map((s) => s.path)
            .filter((p) => p && p !== 'docs')
            .join('/');

          // Remove any .md extensions or README.md/README that might have been incorrectly added (handle multiple occurrences)
          path = path
            .replace(/\.md$/g, '')
            .replace(/\/README\.md(\/README\.md)*$/g, '')
            .replace(/README\.md(\/README\.md)*$/g, '');
          path = path.replace(/\/README(\/README)*$/g, '').replace(/README(\/README)*$/g, '');

          // Remove content root prefix if present
          if (path.startsWith(`${this.contentRoot}/`)) {
            path = path.substring(this.contentRoot.length + 1);
          }

          path = path
            .replace(new RegExp(`^${this.contentRoot}/`), '')
            .replace(new RegExp(`/${this.contentRoot}/`, 'g'), '/');

          // Remove duplicate slashes
          path = path.replace(/\/+/g, '/');

          return path;
        }),
        switchMap((path) => {
          this.loading.set(true);
          this.error.set(null);
          this.notFound.set(false);

          // No translation of this page: continue on the source-locale URL (the server answers such requests with a
          // redirect as well, so this only runs for in-app navigations).
          if (this.redirectToFallbackLocale(`/docs/${path}`.replace(/\/+$/, ''))) {
            return EMPTY;
          }

          // Load content with fallback logic
          return this.loadContentWithFallback(path).pipe(
            catchError((err) => {
              this.error.set('Failed to load documentation');
              console.error('Error loading content:', err);

              return of(null);
            }),
          );
        }),
      )
      .subscribe((metadata) => {
        this.metadata.set(metadata);
        this.loading.set(false);

        if (!metadata) {
          // During SSR, don't perform redirects to avoid loops
          if (!isPlatformBrowser(this.platformId)) {
            this.error.set('Documentation page not found');

            return;
          }

          const currentUrl = this.router.url;

          // Check if URL has malformed patterns that indicate a loop
          if (
            currentUrl.includes('/README/README') ||
            currentUrl.includes('/README.md/README') ||
            currentUrl.match(/\/README(\.md)?\/README/)
          ) {
            // Malformed URL detected - navigate to home and show error
            console.error('Detected malformed URL pattern, redirecting to home:', currentUrl);
            this.router.navigate(['/docs'], { replaceUrl: true });
            this.error.set('Invalid documentation path. Redirected to home.');

            return;
          }

          // Check if URL incorrectly includes content root in the path
          const docsContentRootPath = `/docs/${this.contentRoot}/`;

          if (currentUrl.includes(docsContentRootPath)) {
            const fixedPath = currentUrl
              .replace(docsContentRootPath, '/docs/')
              .replace(/\/README\.md$/, '')
              .replace(/\/README$/, '');

            console.warn(`URL incorrectly includes "${this.contentRoot}", fixing:`, currentUrl, '->', fixedPath);
            this.router.navigate([fixedPath], { replaceUrl: true });

            return;
          }

          // If we're at a subpath and content failed to load, show error instead of redirecting
          if (currentUrl !== '/docs' && currentUrl.startsWith('/docs/')) {
            this.error.set('Documentation page not found');
            this.notFound.set(true);
          } else if (currentUrl !== '/docs') {
            // Invalid URL pattern - redirect to home
            this.router.navigate(['/docs'], { replaceUrl: true });
            this.error.set('Invalid documentation path. Redirected to home.');
          }
        }
      });
  }

  private applyPageMeta(page: DocsPageSummary | null, notFound: boolean): void {
    const pageTitle = page?.title?.trim();
    const title = pageTitle
      ? formatProductMetaTitle(pageTitle, this.environment.application.productName)
      : this.buildPageTitle($localize`:@@featureDocsPage-metaTitlePrefix:Documentation`);

    this.titleService.setTitle(title);

    const summary = page?.summary?.trim();
    const descriptionSource = summary || this.metaDescriptionFallback;
    const description = formatAgenstraMetaDescription(descriptionSource);

    this.metaService.updateTag({ name: 'description', content: description });
    this.metaService.updateTag({ name: 'robots', content: notFound ? DOCS_ROBOTS_NOT_FOUND : DOCS_ROBOTS_INDEXABLE });
    applySocialPreviewMeta((tag) => this.metaService.updateTag(tag), {
      title,
      description: descriptionSource,
      imageUrl: this.environment.socialPreview.urls.image,
      // Bundle locale from <base href>: LOCALE_ID is process-global during on-demand SSR.
      localeId: this.docsLocale.locale,
      type: 'article',
      siteName: this.environment.application.productName,
    });

    // Canonical, hreflang and og:url follow the route (provideCanonicalUrl); a missing page has none.
    if (notFound) {
      this.canonicalUrl.suppress();
    }

    // A missing page answers with 404 during server rendering (the page still shows its not-found message).
    if (this.responseInit) {
      this.responseInit.status = notFound ? 404 : 200;
    }
  }

  /**
   * Leaves the locale build for the source-locale page when the current page has no content in this locale
   * (`/de/docs/x` → `/en/docs/x`, keeping the fragment). `path` is the navigation path being loaded (`currentPath`
   * still holds the previous page until `NavigationEnd`). Returns `true` when it navigated away.
   */
  private redirectToFallbackLocale(path: string): boolean {
    const fallbackLocale = this.docsLocale.fallbackLocaleFor(path);

    if (!fallbackLocale || !isPlatformBrowser(this.platformId)) {
      return false;
    }

    const location = this.document.defaultView?.location;

    if (!location) {
      return false;
    }

    location.replace(`/${fallbackLocale}${path}${location.hash}`);

    return true;
  }

  /**
   * Loads a page's Markdown from the active locale's content folder: the folder README first, then the file itself.
   */
  private loadContentWithFallback(routePath: string): Observable<DocMetadata | null> {
    const contentRoot = this.contentRoot;
    let cleanPath = routePath.replace(/^\/+|\/+$/g, '');

    if (cleanPath.startsWith(`${contentRoot}/`)) {
      cleanPath = cleanPath.substring(contentRoot.length + 1);
    }

    cleanPath = cleanPath.replace(new RegExp(`^${contentRoot}/`), '').replace(new RegExp(`/${contentRoot}/`, 'g'), '/');
    cleanPath = cleanPath.replace(/\.md$/g, '');
    cleanPath = cleanPath.replace(/\/README\.md(\/README\.md)*$/g, '').replace(/README\.md(\/README\.md)*$/g, '');
    cleanPath = cleanPath.replace(/\/README(\/README)*$/g, '').replace(/README(\/README)*$/g, '');
    cleanPath = cleanPath.replace(/\/+/g, '/');

    if (!cleanPath) {
      return this.contentService.loadContent('README.md');
    }

    const readmePath = `${cleanPath}/README.md`;
    const directPath = `${cleanPath}.md`;

    return this.contentService.loadContent(readmePath).pipe(
      switchMap((metadata) => {
        if (metadata) {
          return of(metadata);
        }

        return this.contentService.loadContent(directPath);
      }),
      catchError(() =>
        this.contentService.loadContent(directPath).pipe(
          catchError(() => {
            console.warn(`Failed to load documentation for path: ${routePath} (tried both README.md and direct file)`);

            return of(null);
          }),
        ),
      ),
    );
  }
}
