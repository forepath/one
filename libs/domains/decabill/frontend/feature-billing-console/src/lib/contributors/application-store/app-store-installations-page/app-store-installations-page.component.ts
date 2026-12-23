import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { contributorPageLink } from '../../contributor-ui.registry';
import {
  APP_STORE_ADMIN_ROUTE_DATA_KEY,
  APP_STORE_CATALOG_PAGE_ID,
  APP_STORE_TAB_ID,
} from '../application-store.constants';
import {
  appStoreErrorMessage,
  appText,
  installationStatusLabels,
  installationStatusTone,
  isBusyStatus,
} from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppInstallation } from '../application-store.types';

/**
 * Installed applications across services (customer `/addons/applications`: own; admin
 * `/administration/extensions/applications`: every customer). Rows open the service's Applications tab.
 */
@Component({
  selector: 'framework-app-store-installations-page',
  standalone: true,
  imports: [
    CommonModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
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
    adminTitle: $localize`:@@featureAppStore-installationsAdminTitle:Applications (all customers)`,
    backToDashboard: $localize`:@@featureAppStore-backToDashboard:Back to dashboard`,
    search: $localize`:@@featureAppStore-search:Search`,
    empty: $localize`:@@featureAppStore-noInstallations:No applications installed yet.`,
    store: $localize`:@@featureAppStore-openStore:Open the Application Store`,
    open: $localize`:@@featureAppStore-openService:Open service`,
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

  readonly columns: FpcTableColumn<AppInstallation>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'app', label: this.t.colApp, value: (row) => appText(row.title, this.locale, row.app) },
    { id: 'version', label: this.t.colVersion, value: (row) => row.version, priority: 2 },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.statusLabels[row.status],
      state: (row) => ({
        label: this.statusLabels[row.status],
        tone: installationStatusTone(row.status),
        ...(isBusyStatus(row.status) ? { icon: 'hourglass-split' } : {}),
      }),
    },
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

  readonly rowMenu = (): FpcMenuItem[] => [{ id: 'open', label: this.t.open, icon: 'box-arrow-up-right' }];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.service
      .installations(this.adminMode)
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

  openService(row: AppInstallation): void {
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
