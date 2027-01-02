import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import {
  installationStatusLabels,
  installationStatusTone,
  installationReason,
  openVolumesText,
  operationReason,
  operationLabels,
} from '../../labels/app-installation.labels';
import { appText, targetLabels } from '../../labels/app-store-catalog.labels';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppInstallationsFacade } from '../../state/app-installations/app-installations.facade';
import type { AppInstallation, AppOperation } from '../../types/application-store.types';
import { swarmTabLink } from '../../utils/app-store-links.utils';
import { placeOf } from '../../utils/app-store-targets.utils';

/** Details of an installation: status, values (secrets revealed on request), outputs and the operation history. */
@Component({
  selector: 'decabill-app-installation-details-modal',
  imports: [
    CommonModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    RouterLink,
  ],
  templateUrl: './app-installation-details-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallationDetailsModalComponent {
  private readonly facade = inject(AppInstallationsFacade);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly installation = input.required<AppInstallation>();
  readonly adminMode = input(false);

  readonly statusLabels = installationStatusLabels();
  readonly operations = operationLabels();
  readonly statusTone = installationStatusTone;
  readonly openVolumesText = openVolumesText;
  readonly reason = installationReason;
  readonly operationReason = operationReason;
  private readonly targets = targetLabels();
  readonly t = {
    overview: $localize`:@@application-store-overview:Overview`,
    values: $localize`:@@application-store-values:Settings`,
    outputs: $localize`:@@application-store-outputs:Connection details`,
    history: $localize`:@@application-store-history:History`,
    reveal: $localize`:@@application-store-reveal:Show secrets`,
    noHistory: $localize`:@@application-store-noHistory:No changes yet.`,
    project: $localize`:@@application-store-project:Compose project`,
    version: $localize`:@@application-store-colVersion:Version`,
    status: $localize`:@@application-store-colStatus:Status`,
    containers: $localize`:@@application-store-containers:Containers running`,
    repository: $localize`:@@application-store-repository:Repository`,
    managedHint: $localize`:@@application-store-managedHint:The store manages this project: it is read-only in the Containers add-on and its DNS records and firewall openings are read-only in the DNS and Network add-ons.`,
    stack: $localize`:@@application-store-stack:Stack`,
    managedHintSwarm: $localize`:@@application-store-managedHintSwarm:The store manages this stack: it is read-only on the page of the swarm, and its DNS records are read-only in the DNS add-on.`,
    waiting: $localize`:@@application-store-statusWaiting:Waiting`,
    succeeded: $localize`:@@application-store-opSucceeded:Done`,
    failed: $localize`:@@application-store-opFailed:Failed`,
    running: $localize`:@@application-store-opRunning:Running`,
    queued: $localize`:@@application-store-opQueued:Queued`,
  };

  readonly current = signal<AppInstallation | null>(null);
  readonly history = signal<AppOperation[]>([]);
  readonly revealed = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const installation = this.installation();

      untracked(() => {
        this.current.set(installation);
        this.revealed.set(false);
        this.error.set(null);
        this.facade
          .operations(placeOf(installation), installation.id, this.adminMode())
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: (operations) => this.history.set(operations), error: () => this.history.set([]) });
      });
    });
  }

  facts(): FpcKeyValueItem[] {
    const row = this.current();

    if (!row) return [];

    return [
      { key: 'version', label: this.t.version, value: `${row.version} (${row.appVersion})` },
      ...(row.swarm ? [{ key: 'swarm', label: this.targets.swarm, value: row.swarm.name ?? '-' }] : []),
      ...(row.serverName && !row.swarm ? [{ key: 'server', label: this.targets.server, value: row.serverName }] : []),
      { key: 'project', label: row.swarm ? this.t.stack : this.t.project, value: row.project, mono: true },
      { key: 'containers', label: this.t.containers, value: `${row.runningCount} / ${row.containerCount}` },
      { key: 'repository', label: this.t.repository, value: row.repositoryName },
    ];
  }

  values(): FpcKeyValueItem[] {
    return Object.entries(this.current()?.values ?? {}).map(([key, value]) => ({ key, label: key, value, mono: true }));
  }

  outputs(): FpcKeyValueItem[] {
    return (this.current()?.outputs ?? []).map((output) => ({
      key: output.key,
      label: output.key,
      value: output.value,
      mono: true,
    }));
  }

  volumesLink(row: AppInstallation): ReturnType<typeof swarmTabLink> {
    return swarmTabLink(row.swarm?.id ?? '', 'volumes', this.adminMode());
  }

  title(): string {
    const row = this.current();

    return row ? `${row.name} (${appText(row.title, this.locale, row.app)})` : '';
  }

  opStatus(status: AppOperation['status']): string {
    return this.t[status];
  }

  reveal(): void {
    const row = this.current();

    if (!row) return;

    this.facade
      .reveal(placeOf(row), row.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (revealed) => {
          this.current.set(revealed);
          this.revealed.set(true);
        },
        error: (error: unknown) => this.error.set(appStoreErrorMessage(error)),
      });
  }
}
