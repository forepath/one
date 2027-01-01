import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import {
  ContributorNavigationFacade,
  CUSTOMER_SERVICES_PAGE_SIZE,
  CustomerServicesFacade,
  resolveServiceDisplayLabel,
  resolveServiceSecondaryLabel,
  type CustomerServiceListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent, FpcSidebarSectionComponent } from '@forepath/shared/frontend/ui-components';
import { filter, interval, map } from 'rxjs';

import {
  collectContributorPages,
  contributorAreaRows,
  type ContributorAreaRow,
} from '../../contributors/contributor-ui.registry';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../../contributors/first-party-contributor-ui.modules';
import { customerServiceState } from '../../shared/table-states';

const PAGE_STORAGE_KEY = 'billing-console-sidebar-services-page';

/** The API refreshes old states in the background; the sidebar picks them up with this interval. */
export const SIDEBAR_SERVICES_REFRESH_MS = 60_000;

/** Item id of the open service page (`/subscriptions/<subscription>/services/<item>/…`), else null. */
export function openServiceItemId(url: string): string | null {
  return /^\/subscriptions\/[^/?#]+\/services\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec(url)?.[1] ?? null;
}

/** The customer sidebar's own areas below the fixed pages: Services (paged) and Modules (all of them). */
@Component({
  selector: 'framework-sidebar-areas',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, FpcBadgeComponent, FpcSidebarSectionComponent],
  templateUrl: './sidebar-areas.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAreasComponent {
  private readonly router = inject(Router);
  private readonly servicesFacade = inject(CustomerServicesFacade);
  private readonly navigationFacade = inject(ContributorNavigationFacade);
  private readonly pages = collectContributorPages(FIRST_PARTY_CONTRIBUTOR_UI_MODULES).customer;

  protected readonly pageSize = CUSTOMER_SERVICES_PAGE_SIZE;
  protected readonly servicesLabel = $localize`:@@featureOverview-tabServices:Services`;
  protected readonly modulesLabel = $localize`:@@featureOverview-tabAddons:Modules`;
  protected readonly previousLabel = $localize`:@@featureContainer-previousServices:Previous services`;
  protected readonly nextLabel = $localize`:@@featureContainer-nextServices:Next services`;

  protected readonly services = toSignal(this.servicesFacade.services$, { initialValue: [] });
  protected readonly page = toSignal(this.servicesFacade.page$, { initialValue: { page: 1, pageCount: 1 } });
  /** Both areas appear together, so Modules never jump down when the services arrive. */
  protected readonly loaded = toSignal(this.servicesFacade.loaded$, { initialValue: false });
  protected readonly modules = toSignal(
    this.navigationFacade.customerEntries$.pipe(map((entries) => contributorAreaRows(entries, this.pages, 'customer'))),
    { initialValue: [] as ContributorAreaRow[] },
  );
  protected readonly rows = computed(() => this.services().map(toRow));

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly openItemId = computed(() => openServiceItemId(this.url()));

  constructor() {
    let first = true;

    // Opening a service shows its page of the list; paging away afterwards is left alone.
    effect(() => {
      const aroundItemId = this.openItemId() ?? undefined;

      untracked(() => {
        if (first) this.servicesFacade.load({ page: readPage(), aroundItemId });
        else if (aroundItemId && !this.services().some((service) => service.itemId === aroundItemId)) {
          this.servicesFacade.load({ page: this.page().page, aroundItemId });
        }

        first = false;
      });
    });
    effect(() => {
      if (this.loaded()) writePage(this.page().page);
    });

    interval(SIDEBAR_SERVICES_REFRESH_MS)
      .pipe(
        filter(() => globalThis.document?.visibilityState !== 'hidden'),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.servicesFacade.refresh());
  }

  protected openPage(page: number): void {
    this.servicesFacade.load({ page });
  }
}

function toRow(service: CustomerServiceListItem) {
  const name = resolveServiceDisplayLabel(service);
  const secondary = resolveServiceSecondaryLabel(service);
  const state = customerServiceState(service);

  return {
    itemId: service.itemId,
    name,
    secondary,
    state,
    title: `${secondary ? `${name} (${secondary})` : name}: ${state.label}`,
    icon: service.serviceKind === 'domain' ? 'globe2' : 'hdd-network',
    // Services without a page yet (setting up, failed) open the service list.
    link: service.hasDetailPage
      ? ['/subscriptions', service.subscriptionId, 'services', service.itemId]
      : ['/dashboard'],
    queryParams: service.hasDetailPage ? null : { tab: 'services' },
  };
}

function readPage(): number {
  try {
    const page = Number(globalThis.localStorage?.getItem(PAGE_STORAGE_KEY));

    return Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1;
  } catch {
    return 1;
  }
}

function writePage(page: number): void {
  try {
    globalThis.localStorage?.setItem(PAGE_STORAGE_KEY, String(page));
  } catch {
    // Storage may be unavailable; the list then starts on the first page.
  }
}
