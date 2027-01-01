import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { swarmTabLink } from '../../container-manager/swarms/container-swarms.links';
import { contributorPageLink } from '../../contributor-ui.registry';
import {
  APP_STORE_ADMIN_ROUTE_DATA_KEY,
  APP_STORE_CATALOG_PAGE_ID,
  APP_STORE_SWARM_TAB_ID,
  APP_STORE_TAB_ID,
} from '../application-store.constants';
import {
  appStoreErrorMessage,
  appText,
  installationPlaceText,
  installationState,
  installationStatusLabels,
  installationReason,
  openVolumesText,
} from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppInstallation } from '../application-store.types';

/**
 * Installed applications across services (customer `/addons/applications`: own; admin
 * `/administration/extensions/applications`: every customer). Rows open the Applications tab of the service or
 * swarm.
 */
@Component({
  selector: 'framework-app-store-installations-page',
  standalone: true,
  imports: [
    CommonModule,
    BillingAdminUserSelectComponent,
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
  private readonly service = inject(ApplicationStoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data?.[APP_STORE_ADMIN_ROUTE_DATA_KEY] === true;
  readonly statusLabels = installationStatusLabels();
  readonly t = {
    title: $localize`:@@featureAppStore-installationsTitle:My applications`,
    adminTitle: $localize`:@@featureAppStore-installationsAdminTitle:Applications`,
    filterCustomer: $localize`:@@featureAppStore-filterCustomer:Customer`,
    backToDashboard: $localize`:@@featureAppStore-backToDashboard:Back to dashboard`,
    search: $localize`:@@featureAppStore-search:Search`,
    empty: $localize`:@@featureAppStore-noInstallations:No applications installed yet.`,
    store: $localize`:@@featureAppStore-openStore:Open the Application Store`,
    open: $localize`:@@featureAppStore-openService:Open service`,
    openSwarm: $localize`:@@featureAppStore-openSwarm:Open swarm`,
    colTarget: $localize`:@@featureAppStore-runsOn:Runs on`,
    colName: $localize`:@@featureAppStore-colName:Name`,
    colApp: $localize`:@@featureAppStore-colApp:Application`,
    colVersion: $localize`:@@featureAppStore-colVersion:Version`,
    colStatus: $localize`:@@featureAppStore-colStatus:Status`,
    colAddress: $localize`:@@featureAppStore-colAddress:Web address`,
    updateAvailable: $localize`:@@featureAppStore-updateAvailable:Update available`,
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

  readonly rowMenu = ({ swarm }: AppInstallation): FpcMenuItem[] => [
    { id: 'open', label: swarm ? this.t.openSwarm : this.t.open, icon: 'box-arrow-up-right' },
  ];
  readonly openVolumesText = openVolumesText;
  readonly reason = installationReason;

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.service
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

  volumesLink(row: AppInstallation) {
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
