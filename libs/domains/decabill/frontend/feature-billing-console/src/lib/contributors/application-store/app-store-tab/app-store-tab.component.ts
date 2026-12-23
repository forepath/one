import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  LOCALE_ID,
  OnChanges,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { Subscription, timer } from 'rxjs';

import { AppInstallModalComponent } from '../app-install-modal/app-install-modal.component';
import { AppInstallationDetailsModalComponent } from '../app-installation-details-modal/app-installation-details-modal.component';
import { AppInstallationRemoveModalComponent } from '../app-installation-remove-modal/app-installation-remove-modal.component';
import { AppInstallationSettingsModalComponent } from '../app-installation-settings-modal/app-installation-settings-modal.component';
import { APP_STORE_POLL_MS } from '../application-store.constants';
import {
  appStoreErrorMessage,
  appText,
  installationStatusLabels,
  installationStatusTone,
  isBusyStatus,
} from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppInstallation, AppStoreServiceOverview } from '../application-store.types';

/**
 * "Applications" tab of a service: the applications installed from the store (the shared ingress included) with
 * status, version and web address; install, change, update, redeploy and remove them. Polls while an operation runs.
 */
@Component({
  selector: 'framework-app-store-tab',
  standalone: true,
  imports: [
    CommonModule,
    AppInstallModalComponent,
    AppInstallationDetailsModalComponent,
    AppInstallationRemoveModalComponent,
    AppInstallationSettingsModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './app-store-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreTabComponent implements OnInit, OnChanges {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  @Input() subscriptionId = '';
  @Input() itemId = '';
  @Input() adminMode = false;

  readonly statusLabels = installationStatusLabels();
  readonly t = {
    title: $localize`:@@featureAppStore-tabTitle:Applications`,
    search: $localize`:@@featureAppStore-search:Search`,
    install: $localize`:@@featureAppStore-installApp:Install an application`,
    empty: $localize`:@@featureAppStore-noInstallations:No applications installed yet.`,
    colName: $localize`:@@featureAppStore-colName:Name`,
    colApp: $localize`:@@featureAppStore-colApp:Application`,
    colVersion: $localize`:@@featureAppStore-colVersion:Version`,
    colStatus: $localize`:@@featureAppStore-colStatus:Status`,
    colAddress: $localize`:@@featureAppStore-colAddress:Web address`,
    ingress: $localize`:@@featureAppStore-ingress:Shared ingress`,
    details: $localize`:@@featureAppStore-details:Details`,
    settings: $localize`:@@featureAppStore-settingsAction:Change settings`,
    update: $localize`:@@featureAppStore-updateAction:Update`,
    redeploy: $localize`:@@featureAppStore-redeployAction:Redeploy`,
    retry: $localize`:@@featureAppStore-retryAction:Retry`,
    remove: $localize`:@@featureAppStore-removeAction:Remove`,
    updateAvailable: $localize`:@@featureAppStore-updateAvailable:Update available`,
    takenDown: $localize`:@@featureAppStore-takenDown:Withdrawn by the publisher`,
    updateTitle: $localize`:@@featureAppStore-updateTitle:Update the application`,
    redeployTitle: $localize`:@@featureAppStore-redeployTitle:Redeploy the application`,
    redeployText: $localize`:@@featureAppStore-redeployText:Pulls the images again and recreates the containers. Data in volumes is kept.`,
    started: $localize`:@@featureAppStore-operationStarted:The change started. This tab shows its progress.`,
    limitReached: $localize`:@@featureAppStore-limitReached:This service has reached the maximum number of applications.`,
  };

  readonly overview = signal<AppStoreServiceOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly installOpen = signal(false);
  readonly detailsOpen = signal(false);
  readonly settingsOpen = signal(false);
  readonly removeOpen = signal(false);
  readonly updateOpen = signal(false);
  readonly redeployOpen = signal(false);
  readonly selected = signal<AppInstallation | null>(null);
  private poll: Subscription | null = null;
  private enteredKey = '';

  readonly installations = computed(() => this.overview()?.installations ?? []);
  readonly target = computed(() => ({ subscriptionId: this.subscriptionId, itemId: this.itemId }));
  readonly canInstall = computed(() => {
    const overview = this.overview();

    return (
      !!overview &&
      overview.installations.filter((installation) => installation.role === 'app').length <
        overview.limits.maxInstallations
    );
  });

  readonly columns: FpcTableColumn<AppInstallation>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'app', label: this.t.colApp, value: (row) => appText(row.title, this.locale, row.app) },
    { id: 'version', label: this.t.colVersion, value: (row) => `${row.version} (${row.appVersion})`, priority: 2 },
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
    { id: 'address', label: this.t.colAddress, value: (row) => this.addresses(row).join(', '), priority: 3 },
  ];

  readonly rowMenu = (row: AppInstallation): FpcMenuItem[] => {
    const busy = isBusyStatus(row.status) || !!row.pendingOperation;
    const app = row.role === 'app';

    return [
      { id: 'details', label: this.t.details, icon: 'info-circle' },
      ...(app ? [{ id: 'settings', label: this.t.settings, icon: 'sliders', disabled: busy }] : []),
      ...(row.updateAvailable
        ? [
            {
              id: 'update',
              label: `${this.t.update} (${row.updateAvailable})`,
              icon: 'arrow-up-circle',
              disabled: busy,
            },
          ]
        : []),
      {
        id: 'redeploy',
        label: row.status === 'failed' && !row.lastDeployedAt ? this.t.retry : this.t.redeploy,
        icon: 'arrow-repeat',
        disabled: busy,
      },
      { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true, disabled: busy },
    ];
  };

  ngOnInit(): void {
    this.enter();
  }

  ngOnChanges(): void {
    this.enter();
  }

  text(value: Parameters<typeof appText>[0], fallback = ''): string {
    return appText(value, this.locale, fallback);
  }

  addresses(row: AppInstallation): string[] {
    return Object.values(row.bindings.http ?? {}).flatMap((entry) => (entry.enabled && entry.fqdn ? [entry.fqdn] : []));
  }

  reload(): void {
    if (!this.subscriptionId || !this.itemId) return;

    this.loading.set(true);
    this.service
      .overview(this.subscriptionId, this.itemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.loading.set(false);
          this.error.set(null);
          this.overview.set(overview);
          this.schedulePoll(overview);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(appStoreErrorMessage(error));
        },
      });
  }

  onRowAction(row: AppInstallation, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'details':
        this.detailsOpen.set(true);
        break;
      case 'settings':
        this.settingsOpen.set(true);
        break;
      case 'update':
        this.updateOpen.set(true);
        break;
      case 'redeploy':
        this.redeployOpen.set(true);
        break;
      case 'remove':
        this.removeOpen.set(true);
        break;
    }
  }

  confirmUpdate(): void {
    const row = this.selected();

    this.updateOpen.set(false);

    if (!row?.updateAvailable) return;

    this.run(this.service.update(this.subscriptionId, this.itemId, row.id, row.updateAvailable, this.adminMode));
  }

  confirmRedeploy(): void {
    const row = this.selected();

    this.redeployOpen.set(false);

    if (row) this.run(this.service.redeploy(this.subscriptionId, this.itemId, row.id, this.adminMode));
  }

  updateText(): string {
    const row = this.selected();

    return row?.updateAvailable
      ? $localize`:@@featureAppStore-updateText:${row.name}:name: is updated from ${row.version}:from: to ${row.updateAvailable}:to:. If the update fails, the current version is restored.`
      : '';
  }

  changedRemotely(): void {
    this.reload();
  }

  private run(request: ReturnType<ApplicationStoreService['redeploy']>): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.notify.success(this.t.started);
        this.reload();
      },
      error: (error: unknown) => this.notify.error(appStoreErrorMessage(error)),
    });
  }

  private enter(): void {
    const key = `${this.adminMode}:${this.subscriptionId}:${this.itemId}`;

    if (!this.subscriptionId || !this.itemId || key === this.enteredKey) return;

    this.enteredKey = key;
    this.overview.set(null);
    this.reload();
  }

  private schedulePoll(overview: AppStoreServiceOverview): void {
    this.poll?.unsubscribe();
    this.poll = null;

    if (
      overview.installations.some((installation) => isBusyStatus(installation.status) || installation.pendingOperation)
    ) {
      this.poll = timer(APP_STORE_POLL_MS)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.reload());
    }
  }
}
