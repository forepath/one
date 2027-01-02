import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { SwarmStackVolumeChoice } from '@decabill/container-manager-api';
import { SWARM_VOLUMES_DIALOG } from '@decabill/container-manager-api';
import { OfferedDialogDirective } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { AppInstallModalComponent } from '../app-install-modal/app-install-modal.component';
import { AppInstallationDetailsModalComponent } from '../app-installation-details-modal/app-installation-details-modal.component';
import { AppInstallationRemoveModalComponent } from '../app-installation-remove-modal/app-installation-remove-modal.component';
import { AppInstallationSettingsModalComponent } from '../app-installation-settings-modal/app-installation-settings-modal.component';
import { AppVolumeQuestions, questionedVolumes } from '../app-volume-questions';
import {
  appStoreErrorMessage,
  appText,
  installationState,
  installationStatusLabels,
  installationReason,
  openVolumesText,
  settlingText,
} from '../application-store.labels';
import { swarmTabLink } from '../application-store.links';
import { ApplicationStoreService } from '../application-store.service';
import { installationActions } from '../application-store.targets';
import type {
  AppInstallation,
  AppStoreAccessOverview,
  AppStorePlace,
  AppStoreWebEntryServer,
} from '../application-store.types';

/**
 * Applications of one server or one swarm: status, version and web address; install, change, update, redeploy and
 * remove them. The tabs around it load the installations.
 */
@Component({
  selector: 'framework-app-installations-table',
  standalone: true,
  imports: [
    CommonModule,
    AppInstallModalComponent,
    AppInstallationDetailsModalComponent,
    AppInstallationRemoveModalComponent,
    AppInstallationSettingsModalComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcTableCellDirective,
    RouterLink,
    OfferedDialogDirective,
  ],
  providers: [AppVolumeQuestions],
  templateUrl: './app-installations-table.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallationsTableComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  readonly questions = inject(AppVolumeQuestions);
  readonly volumesDialog = SWARM_VOLUMES_DIALOG;
  readonly volumesQuestion = computed(() =>
    this.questions.question({
      saveLabel: this.t.update,
      isSaving: this.updating(),
      error: this.updateError(),
      confirm: (volumes) => this.update(volumes),
    }),
  );

  readonly place = input.required<AppStorePlace>();
  readonly overview = input<AppStoreAccessOverview | null>(null);
  readonly entryServer = input<AppStoreWebEntryServer | null>(null);
  readonly adminMode = input(false);
  readonly loading = input(false);
  readonly canInstall = input(false);
  /** Applications can only be removed (a swarm without the store). */
  readonly blocked = input(false);
  readonly persistKey = input.required<string>();
  readonly testId = input.required<string>();
  /** Something changed, or the customer asked for a fresh list. */
  readonly refresh = output<void>();
  /** Swarms: the entry server for web addresses. */
  readonly webEntry = output<void>();

  readonly statusLabels = installationStatusLabels();
  readonly t = {
    title: $localize`:@@featureAppStore-tabTitle:Applications`,
    search: $localize`:@@featureAppStore-search:Search`,
    install: $localize`:@@featureAppStore-installApp:Install an application`,
    entry: $localize`:@@featureAppStore-entryServer:Entry server`,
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
  };

  readonly searchQuery = signal('');
  readonly installOpen = signal(false);
  readonly detailsOpen = signal(false);
  readonly settingsOpen = signal(false);
  readonly removeOpen = signal(false);
  readonly updateOpen = signal(false);
  readonly redeployOpen = signal(false);
  readonly selected = signal<AppInstallation | null>(null);
  readonly updating = signal(false);
  readonly updateError = signal<string | null>(null);

  readonly inSwarm = computed(() => 'swarmId' in this.place());
  readonly installations = computed(() => this.overview()?.installations ?? []);
  readonly openVolumesText = openVolumesText;
  readonly reason = installationReason;
  readonly settlingText = settlingText;

  readonly columns: FpcTableColumn<AppInstallation>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'app', label: this.t.colApp, value: (row) => appText(row.title, this.locale, row.app) },
    { id: 'version', label: this.t.colVersion, value: (row) => `${row.version} (${row.appVersion})`, priority: 2 },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.statusLabels[row.status],
      state: installationState,
    },
    { id: 'address', label: this.t.colAddress, value: (row) => this.addresses(row).join(', '), priority: 3 },
  ];

  readonly rowMenu = (row: AppInstallation): FpcMenuItem[] => {
    const can = installationActions(row, this.blocked());

    return [
      { id: 'details', label: this.t.details, icon: 'info-circle' },
      ...(row.role === 'app'
        ? [{ id: 'settings', label: this.t.settings, icon: 'sliders', disabled: !can.change }]
        : []),
      ...(row.updateAvailable
        ? [
            {
              id: 'update',
              label: `${this.t.update} (${row.updateAvailable})`,
              icon: 'arrow-up-circle',
              disabled: !can.update,
            },
          ]
        : []),
      {
        id: 'redeploy',
        label: row.status === 'failed' && !row.lastDeployedAt ? this.t.retry : this.t.redeploy,
        icon: 'arrow-repeat',
        disabled: !can.redeploy,
      },
      { id: 'remove', label: this.t.remove, icon: 'trash', danger: true, dividerBefore: true, disabled: !can.remove },
    ];
  };

  addresses(row: AppInstallation): string[] {
    return Object.values(row.bindings.http ?? {}).flatMap((entry) => (entry.enabled && entry.fqdn ? [entry.fqdn] : []));
  }

  volumesLink(row: AppInstallation) {
    return swarmTabLink(row.swarm?.id ?? '', 'volumes', this.adminMode());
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
    this.updateOpen.set(false);
    this.updateError.set(null);
    this.update([]);
  }

  /** Updates the application; new local data in a swarm is asked about first. */
  update(volumes: SwarmStackVolumeChoice[]): void {
    const row = this.selected();
    const place = this.place();

    if (!row?.updateAvailable || this.updating()) return;

    this.updating.set(true);
    this.service
      .update(
        place,
        row.id,
        { version: row.updateAvailable, ...(volumes.length > 0 ? { volumes } : {}) },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.updating.set(false);
          this.questions.close();
          this.started();
        },
        error: (error: unknown) => {
          const questioned = questionedVolumes(error);

          if (questioned && 'swarmId' in place) {
            this.questions
              .ask(place.swarmId, this.adminMode(), questioned)
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe((asked) => {
                this.updating.set(false);

                if (!asked) this.notify.error(appStoreErrorMessage(error));
              });

            return;
          }

          this.updating.set(false);

          // Shown in the dialog while it is open, not behind it.
          if (this.questions.current()) this.updateError.set(appStoreErrorMessage(error));
          else this.notify.error(appStoreErrorMessage(error));
        },
      });
  }

  confirmRedeploy(): void {
    const row = this.selected();

    this.redeployOpen.set(false);

    if (row) this.run(this.service.redeploy(this.place(), row.id, this.adminMode()));
  }

  updateText(): string {
    const row = this.selected();

    return row?.updateAvailable
      ? $localize`:@@featureAppStore-updateText:${row.name}:name: is updated from ${row.version}:from: to ${row.updateAvailable}:to:. If the update fails, the current version is restored.`
      : '';
  }

  private run(request: Observable<AppInstallation>): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.started(),
      error: (error: unknown) => this.notify.error(appStoreErrorMessage(error)),
    });
  }

  private started(): void {
    this.notify.success(this.t.started);
    this.refresh.emit();
  }
}
