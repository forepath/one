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
  appStoreErrorMessage,
  appText,
  installationStatusLabels,
  installationStatusTone,
  operationLabels,
} from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppInstallation, AppOperation } from '../application-store.types';

/** Details of an installation: status, values (secrets revealed on request), outputs and the operation history. */
@Component({
  selector: 'framework-app-installation-details-modal',
  standalone: true,
  imports: [
    CommonModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './app-installation-details-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallationDetailsModalComponent {
  private readonly service = inject(ApplicationStoreService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly installation = input.required<AppInstallation>();
  readonly adminMode = input(false);

  readonly statusLabels = installationStatusLabels();
  readonly operations = operationLabels();
  readonly statusTone = installationStatusTone;
  readonly t = {
    overview: $localize`:@@featureAppStore-overview:Overview`,
    values: $localize`:@@featureAppStore-values:Settings`,
    outputs: $localize`:@@featureAppStore-outputs:Connection details`,
    history: $localize`:@@featureAppStore-history:History`,
    reveal: $localize`:@@featureAppStore-reveal:Show secrets`,
    close: $localize`:@@featureAppStore-close:Close`,
    noHistory: $localize`:@@featureAppStore-noHistory:No changes yet.`,
    project: $localize`:@@featureAppStore-project:Compose project`,
    version: $localize`:@@featureAppStore-colVersion:Version`,
    status: $localize`:@@featureAppStore-colStatus:Status`,
    containers: $localize`:@@featureAppStore-containers:Containers running`,
    repository: $localize`:@@featureAppStore-repository:Repository`,
    managedHint: $localize`:@@featureAppStore-managedHint:The store manages this project: it is read-only in the Container Manager and its DNS records and firewall openings are read-only in the DNS and Network Manager.`,
    succeeded: $localize`:@@featureAppStore-opSucceeded:Done`,
    failed: $localize`:@@featureAppStore-opFailed:Failed`,
    running: $localize`:@@featureAppStore-opRunning:Running`,
    queued: $localize`:@@featureAppStore-opQueued:Queued`,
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
        this.service
          .operations(installation.subscriptionId, installation.itemId, installation.id, this.adminMode())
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
      { key: 'project', label: this.t.project, value: row.project, mono: true },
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

    this.service
      .reveal(row.subscriptionId, row.itemId, row.id, this.adminMode())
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
