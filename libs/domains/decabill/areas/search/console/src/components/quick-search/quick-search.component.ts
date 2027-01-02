import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EnvironmentInjector,
  inject,
  input,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { type Route, Router } from '@angular/router';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import {
  QUICK_SEARCH_HOST,
  type QuickSearchNavEntry,
  type QuickSearchPageArea,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcCommandPaletteComponent,
  FpcEmptyStateComponent,
  type FpcCommandActivateEvent,
  type FpcCommandGroup,
} from '@forepath/shared/frontend/ui-components';
import type { QuickSearchLink } from '@forepath/shared/frontend/util-contributor-ui';

import { QUICK_SEARCH_MAX_PAGES } from '../../constants/quick-search.constants';
import { QuickSearchFacade } from '../../state/quick-search/quick-search.facade';
import { isOccupied, isTyping } from '../../utils/keyboard-target.utils';
import { inKindOrder, toPageGroup, toRecordGroups } from '../../utils/quick-search-groups.utils';
import { buildQuickSearchPages, collectRoutePages, searchPages } from '../../utils/quick-search-pages.utils';

/**
 * Quick search of the console's top bar (same trigger and palette as the documentation search): pages from the
 * navigation at once, records from the API as they arrive. Ctrl / ⌘ + K or "/" opens it from anywhere. A hit of the
 * other console mode switches the mode, because the mode follows the page.
 */
@Component({
  selector: 'framework-quick-search',
  standalone: true,
  imports: [FpcCommandPaletteComponent, FpcEmptyStateComponent],
  templateUrl: './quick-search.component.html',
  styleUrl: './quick-search.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [QuickSearchFacade],
  host: { '(document:keydown)': 'onDocumentKeydown($event)' },
})
export class QuickSearchComponent {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly injector = inject(EnvironmentInjector);
  private readonly search = inject(QuickSearchFacade);
  private readonly host = inject(QUICK_SEARCH_HOST);
  private readonly productName = inject(ENVIRONMENT).application.productName;

  /** Navigation entries the user sees in either mode; the pages are derived from them. */
  readonly navigation = input.required<readonly QuickSearchNavEntry[]>();
  readonly mode = input.required<'user' | 'admin'>();
  readonly canAccessAdministration = input(false);
  readonly canAccessAdminOnly = input(false);

  protected readonly placeholder = $localize`:@@search-placeholder:Search pages and records`;
  protected readonly triggerTitle = $localize`:@@search-triggerTitle:Search pages and records (Ctrl / ⌘ + K)`;
  protected readonly title = $localize`:@@search-title:Search`;
  private readonly pagesLabel = $localize`:@@search-pages:Pages`;
  private readonly areaLabels = {
    user: $localize`:@@search-areaCustomer:Customer area`,
    admin: $localize`:@@search-areaAdministration:Administration`,
    // Sign-in, access tokens and connected apps: the same pages in both areas.
    shared: $localize`:@@search-areaAuthentication:Authentication`,
  };
  private readonly kinds = inKindOrder(this.host.listKinds());

  protected readonly open = signal(false);
  protected readonly query = this.search.query;
  protected readonly loading = this.search.loading;

  private readonly pages = computed(() => {
    // The navigation only lists what the role and the switched-on features allow; pages below an entry share its
    // guards. The console decides only about those that can differ from their entry.
    const openGuards = this.host.listOpenGuards({ isAdminOnlyOpen: this.canAccessAdminOnly() });

    return buildQuickSearchPages(
      this.navigation(),
      [
        ...collectRoutePages(this.router.config, openGuards, (route) => this.titleOf(route)),
        ...this.host.listParameterPages().map((path) => ({ path, title: '' })),
      ],
      this.host.listPageTexts(),
      (path) => this.host.findPageArea(path),
    );
  });

  protected readonly groups = computed<FpcCommandGroup<QuickSearchLink>[]>(() => {
    const text = this.search.text();
    const badgeOf = (area: QuickSearchPageArea): string | null => this.areaBadge(area);

    return [
      toPageGroup(searchPages(this.pages(), text, this.mode(), QUICK_SEARCH_MAX_PAGES), this.pagesLabel, badgeOf),
      ...toRecordGroups(
        this.kinds,
        this.search.records(),
        text,
        this.mode() === 'admin' ? 'admin' : 'customer',
        badgeOf,
      ),
    ];
  });

  private readonly hitCount = computed(() => this.groups().reduce((sum, group) => sum + group.items.length, 0));
  protected readonly emptyMessage = computed(() => {
    if (!this.search.text()) {
      return $localize`:@@search-typeToSearch:Type to find pages, services, invoices and more.`;
    }

    if (this.loading()) return $localize`:@@search-searching:Searching…`;

    return this.failureMessage() ?? $localize`:@@search-noResults:Nothing found.`;
  });
  protected readonly failureMessage = computed(() => {
    switch (this.search.failed()) {
      case 'limited':
        return $localize`:@@search-limited:Too many searches in a short time. Try again in a minute.`;
      case 'error':
        return $localize`:@@search-failed:Records could not be searched. Try again.`;
      default:
        return null;
    }
  });
  /** Spoken once a search is done. */
  protected readonly statusMessage = computed(() => {
    if (!this.search.text() || this.loading()) return '';

    const count = this.hitCount();

    if (count === 0) return this.emptyMessage();

    const found = $localize`:@@search-found:Results: ${count}:count:`;

    return [found, this.failureMessage()].filter(Boolean).join('. ');
  });

  protected openPalette(): void {
    this.open.set(true);
  }

  protected onOpenChange(open: boolean): void {
    this.open.set(open);

    if (!open) this.query.set('');
  }

  protected onActivate(event: FpcCommandActivateEvent<QuickSearchLink>): void {
    const link = event.item.data;

    if (!link) return;

    const target = this.router.createUrlTree(link.commands, { queryParams: link.queryParams });

    if (event.newTab) {
      window.open(this.location.prepareExternalUrl(this.router.serializeUrl(target)), '_blank', 'noopener');

      return;
    }

    this.onOpenChange(false);
    void this.router.navigateByUrl(target);
  }

  protected onDocumentKeydown(event: KeyboardEvent): void {
    if (this.open() || event.defaultPrevented) return;

    const isShortcut =
      (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
    const isSlash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target);

    if ((!isShortcut && !isSlash) || isOccupied(event.target)) return;

    event.preventDefault();
    this.openPalette();
  }

  private areaBadge(area: QuickSearchPageArea): string | null {
    return this.canAccessAdministration() ? this.areaLabels[area] : null;
  }

  /** Page title of a route without the product name. */
  private titleOf(route: Route): string | null {
    let title: unknown = route.title;

    if (typeof title === 'function') {
      const resolve = title as () => unknown;

      try {
        title = runInInjectionContext(this.injector, () => resolve());
      } catch {
        return null;
      }
    }

    return typeof title === 'string' ? title.replace(` :: ${this.productName}`, '').trim() || null : null;
  }
}
