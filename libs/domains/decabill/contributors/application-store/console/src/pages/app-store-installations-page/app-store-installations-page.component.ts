import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { contributorPageLink, CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  APP_STORE_ADMIN_ROUTE_DATA_KEY,
  APP_STORE_CATALOG_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from '../../constants/application-store.constants';
import {
  installationPlaceText,
  installationState,
  installationStatusLabels,
  installationReason,
  openVolumesText,
} from '../../labels/app-installation.labels';
import { appText } from '../../labels/app-store-catalog.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppInstallation } from '../../types/application-store.types';
import { swarmTabLink } from '../../utils/app-store-links.utils';

/**
 * Installed applications across services (customer `/addons/applications`: own; admin
 * `/administration/extensions/applications`: every customer). Rows open the Applications tab of the service or
 * swarm.
 */
@Component({
  selector: 'decabill-app-store-installations-page',
  imports: [
    CommonModule,
    CustomerSelectDirective,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    RouterLink,
  ],
  templateUrl: './app-store-installations-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreInstallationsPageComponent implements OnInit {
  private readonly facade = inject(AppInstallationsFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data?.[APP_STORE_ADMIN_ROUTE_DATA_KEY] === true;
  readonly statusLabels = installationStatusLabels();
  readonly t = {
    title: $localize`:@@application-store-installationsTitle:My applications`,
    adminTitle: $localize`:@@application-store-installationsAdminTitle:Applications`,
    filterCustomer: $localize`:@@application-store-filterCustomer:Customer`,
    backToDashboard: $localize`:@@application-store-backToDashboard:Back to dashboard`,
    search: $localize`:@@application-store-search:Search`,
    empty: $localize`:@@application-store-noInstallations:No applications installed yet.`,
    store: $localize`:@@application-store-openStore:Open the Application Store`,
    open: $localize`:@@application-store-openService:Open service`,
    openSwarm: $localize`:@@application-store-openSwarm:Open swarm`,
    colTarget: $localize`:@@application-store-runsOn:Runs on`,
    colName: $localize`:@@application-store-colName:Name`,
    colApp: $localize`:@@application-store-colApp:Application`,
    colVersion: $localize`:@@application-store-colVersion:Version`,
    colStatus: $localize`:@@application-store-colStatus:Status`,
    colAddress: $localize`:@@application-store-colAddress:Web address`,
    updateAvailable: $localize`:@@application-store-updateAvailable:Update available`,
  };

  readonly rows = signal<AppInstallation[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  /** Admin customer filter (applied) and its draft in the filter panel. */
  readonly userFilter = signal('');
  readonly filtersOpen = signal(false);
  userFilterDraft = '';

  readonly columns: FpcTableColumn<AppInstallation>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'app', label: this.t.colApp, value: (row) => appText(row.title, this.locale, row.app) },
    { id: 'version', label: this.t.colVersion, value: (row) => row.version, priority: 2 },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.statusLabels[row.status],
      state: installationState,
    },
    { id: 'target', label: this.t.colTarget, value: installationPlaceText, priority: 2 },
    {
      id: 'address',
      label: this.t.colAddress,
      value: (row) =>
        Object.values(row.bindings.http ?? {})
          .filter((entry) => entry.enabled)
          .map((entry) => entry.fqdn)
          .join(', '),
      priority: 3,
    },
  ];

  readonly openVolumesText = openVolumesText;
  readonly reason = installationReason;

  readonly rowMenu = ({ swarm }: AppInstallation): FpcMenuItem[] => [
    { id: 'open', label: swarm ? this.t.openSwarm : this.t.open, icon: 'box-arrow-up-right' },
  ];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.facade
      .installations(this.adminMode, this.adminMode ? this.userFilter() : null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(rows);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  applyFilters(): void {
    this.userFilter.set(this.userFilterDraft.trim());
    this.filtersOpen.set(false);
    this.reload();
  }

  /** Picking (or clearing) a customer in the drawer applies at once, like the drawer's other fields. */
  onCustomerPicked(userId: string): void {
    this.userFilterDraft = userId ?? '';
    this.userFilter.set(this.userFilterDraft.trim());
    this.reload();
  }

  clearFilters(): void {
    this.userFilterDraft = '';
    this.userFilter.set('');
    this.reload();
  }

  volumesLink(row: AppInstallation): ReturnType<typeof swarmTabLink> {
    return swarmTabLink(row.swarm?.id ?? '', 'volumes', this.adminMode);
  }

  openService(row: AppInstallation): void {
    if (row.swarm) {
      const { commands, queryParams } = swarmTabLink(row.swarm.id, APP_STORE_SWARM_TAB_ID, this.adminMode);

      void this.router.navigate(commands, { queryParams });

      return;
    }

    void this.router.navigate([
      ...(this.adminMode ? ['/administration'] : ['/']),
      'subscriptions',
      row.subscriptionId,
      'services',
      row.itemId,
      APP_STORE_TAB_ID,
    ]);
  }

  openStore(): void {
    void this.router.navigate(contributorPageLink('customer', APP_STORE_CATALOG_PAGE_ID));
  }
}
