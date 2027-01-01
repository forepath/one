import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { type Route, Router } from '@angular/router';
import {
  BillingCapabilitiesFacade,
  QUICK_SEARCH_MIN_LENGTH,
  QuickSearchService,
  type QuickSearchRecord,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { adminGuard, adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import {
  FpcCommandPaletteComponent,
  FpcEmptyStateComponent,
  type FpcCommandActivateEvent,
  type FpcCommandGroup,
} from '@forepath/shared/frontend/ui-components';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import type { ConsoleMode } from '../container/console-mode';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';
import { adminDocumentsLegacyTabRedirect } from '../documents/admin/admin-documents-routing';
import { accountingEnabledGuard, accountingGlobalAccessGuard } from '../guards/accounting-enabled.guard';
import { billingAdminGuard } from '../guards/billing-admin.guard';
import { contributorPageGuard } from '../guards/contributor-page.guard';
import { datevExportEnabledGuard } from '../guards/datev-export-enabled.guard';

import type { ModuleQuickSearchKinds, QuickSearchKind, QuickSearchLink } from './quick-search-kinds.types';
import { quickSearchPageTexts } from './quick-search-page-texts';
import {
  buildQuickSearchPages,
  collectRoutePages,
  searchPages,
  type QuickSearchNavEntry,
  type QuickSearchPage,
} from './quick-search-pages';
import { quickSearchRecordKinds, quickSearchRecordLink } from './quick-search-records';
import { containsAllWords, normalizeSearchText, searchWords } from './quick-search-text';

export const QUICK_SEARCH_DEBOUNCE_MS = 250;
const MAX_PAGES = 8;

interface RecordsState {
  query: string;
  records: QuickSearchRecord[];
  failed: 'error' | 'limited' | null;
}

const NO_RECORDS: RecordsState = { query: '', records: [], failed: null };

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
  host: { '(document:keydown)': 'onDocumentKeydown($event)' },
})
export class QuickSearchComponent {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly injector = inject(EnvironmentInjector);
  private readonly service = inject(QuickSearchService);
  private readonly capabilities = inject(BillingCapabilitiesFacade);
  private readonly productName = inject(ENVIRONMENT).application.productName;

  /** Navigation entries the user sees in either mode; the pages are derived from them. */
  readonly navigation = input.required<readonly QuickSearchNavEntry[]>();
  readonly mode = input.required<ConsoleMode>();
  readonly canAccessAdministration = input(false);
  readonly canAccessAdminOnly = input(false);

  protected readonly placeholder = $localize`:@@featureQuickSearch-placeholder:Search pages and records`;
  protected readonly triggerTitle = $localize`:@@featureQuickSearch-triggerTitle:Search pages and records (Ctrl / ⌘ + K)`;
  protected readonly title = $localize`:@@featureQuickSearch-title:Search`;
  private readonly pagesLabel = $localize`:@@featureQuickSearch-pages:Pages`;
  private readonly areaLabels = {
    user: $localize`:@@featureQuickSearch-areaCustomer:Customer area`,
    admin: $localize`:@@featureQuickSearch-areaAdministration:Administration`,
    // Sign-in, access tokens and connected apps: the same pages in both areas.
    shared: $localize`:@@featureQuickSearch-areaAuthentication:Authentication`,
  };
  private readonly moduleKinds: ModuleQuickSearchKinds = Object.assign(
    {},
    ...FIRST_PARTY_CONTRIBUTOR_UI_MODULES.map((module) => module.quickSearchKinds?.() ?? {}),
  );
  /** Groups in the order they are shown; records of an unknown kind (newer API) are left out. */
  private readonly kinds: [string, QuickSearchKind][] = Object.entries({
    ...quickSearchRecordKinds(),
    ...this.moduleKinds,
  });

  protected readonly open = signal(false);
  protected readonly query = signal('');
  private readonly text = computed(() => this.query().trim().replace(/\s+/g, ' '));

  private readonly accountingGlobal = toSignal(this.capabilities.accountingGlobalAccess$, { initialValue: false });
  private readonly pages = computed(() => {
    // The navigation only lists what the role and the switched-on features allow; pages below an entry share its
    // guards. Only the guards that can differ from their entry are decided here.
    const openGuards = new Set<unknown>([
      authGuard,
      adminGuard,
      billingAdminGuard,
      contributorPageGuard,
      accountingEnabledGuard,
      datevExportEnabledGuard,
      adminDocumentsLegacyTabRedirect,
      ...(this.canAccessAdminOnly() ? [adminOnlyGuard] : []),
      ...(this.accountingGlobal() ? [accountingGlobalAccessGuard] : []),
    ]);

    return buildQuickSearchPages(
      this.navigation(),
      collectRoutePages(this.router.config, openGuards, (route) => this.titleOf(route)),
      quickSearchPageTexts(),
    );
  });

  private readonly result = toSignal(
    toObservable(this.text).pipe(
      debounceTime(QUICK_SEARCH_DEBOUNCE_MS),
      distinctUntilChanged(),
      // A newer text cancels the running request.
      switchMap((query) =>
        query.length < QUICK_SEARCH_MIN_LENGTH
          ? of({ ...NO_RECORDS, query })
          : this.service.search(query).pipe(
              map((records): RecordsState => ({ query, records, failed: null })),
              catchError((error: unknown) =>
                of<RecordsState>({
                  query,
                  records: [],
                  failed: error instanceof HttpErrorResponse && error.status === 429 ? 'limited' : 'error',
                }),
              ),
            ),
      ),
      takeUntilDestroyed(),
    ),
    { initialValue: NO_RECORDS },
  );

  protected readonly loading = computed(
    () => this.text().length >= QUICK_SEARCH_MIN_LENGTH && this.result().query !== this.text(),
  );
  protected readonly failed = computed(() => (this.loading() ? null : this.result().failed));

  /** Records of the shown text; while new ones load, those of the previous text that still match. */
  private readonly records = computed(() => {
    const { records } = this.result();

    if (this.text().length < QUICK_SEARCH_MIN_LENGTH) return [];

    if (!this.loading()) return records;

    const words = searchWords(this.text());

    return records.filter((record) => containsAllWords([record.title, record.subtitle, record.number], words));
  });

  protected readonly groups = computed<FpcCommandGroup<QuickSearchLink>[]>(() => {
    const ownArea = this.mode() === 'admin' ? 'admin' : 'customer';
    const records = this.records();
    const text = normalizeSearchText(this.text());
    const isExact = ({ title, number, subtitle }: QuickSearchRecord): boolean =>
      [title, number, subtitle].some((value) => value !== null && normalizeSearchText(value) === text);
    // Exact name or number first, then the own area, then the order of the answer (best match first).
    const rank = (record: QuickSearchRecord): number => (isExact(record) ? 0 : 2) + Number(record.area !== ownArea);
    const recordGroups = this.kinds.map(([type, kind]) => {
      const hits = records.filter((record) => record.type === type).sort((a, b) => rank(a) - rank(b));

      return {
        exact: hits.some(isExact),
        group: {
          id: type,
          label: kind.label,
          items: hits.map((record) => ({
            id: `${record.area}-${record.id}`,
            label: record.title,
            hint: record.subtitle ?? (record.number !== record.title ? record.number : null),
            icon: kind.icon,
            badge: this.areaBadge(record.area === 'admin' ? 'admin' : 'user'),
            data: this.moduleKinds[type]?.link(record) ?? quickSearchRecordLink(record),
          })),
        },
      };
    });

    return [
      {
        id: 'pages',
        label: this.pagesLabel,
        items: searchPages(this.pages(), this.text(), this.mode(), MAX_PAGES).map((page) => ({
          id: page.path,
          label: page.label,
          hint: page.hint,
          icon: page.icon,
          badge: this.areaBadge(page.area),
          data: { commands: [page.path] },
        })),
      },
      ...recordGroups.sort((a, b) => Number(b.exact) - Number(a.exact)).map(({ group }) => group),
    ];
  });

  private readonly hitCount = computed(() => this.groups().reduce((sum, group) => sum + group.items.length, 0));
  protected readonly emptyMessage = computed(() => {
    if (!this.text()) {
      return $localize`:@@featureQuickSearch-typeToSearch:Type to find pages, services, invoices and more.`;
    }

    if (this.loading()) return $localize`:@@featureQuickSearch-searching:Searching…`;

    return this.failureMessage() ?? $localize`:@@featureQuickSearch-noResults:Nothing found.`;
  });
  protected readonly failureMessage = computed(() => {
    switch (this.failed()) {
      case 'limited':
        return $localize`:@@featureQuickSearch-limited:Too many searches in a short time. Try again in a minute.`;
      case 'error':
        return $localize`:@@featureQuickSearch-failed:Records could not be searched. Try again.`;
      default:
        return null;
    }
  });
  /** Spoken once a search is done. */
  protected readonly statusMessage = computed(() => {
    if (!this.text() || this.loading()) return '';

    const count = this.hitCount();

    if (count === 0) return this.emptyMessage();

    const found = $localize`:@@featureQuickSearch-found:Results: ${count}:count:`;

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

  private areaBadge(area: QuickSearchPage['area']): string | null {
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

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Dialogs keep their unsaved input; code editors use Ctrl + K themselves. */
function isOccupied(target: EventTarget | null): boolean {
  return (
    document.querySelector('.modal.show') !== null || (target instanceof Element && !!target.closest('.monaco-editor'))
  );
}
