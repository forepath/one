import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  computed,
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
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcProgressComponent,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';
import { type Observable, type Subscription, timer } from 'rxjs';

import { formatMetricBytes } from '../../../service-detail-page/service-metrics-section/service-metrics.format';
import { LogOutputComponent } from '../../../shared/log-output/log-output.component';
import { BACKUPS_POLL_MS } from '../backup-manager.constants';
import {
  backupErrorMessage,
  backupReasonText,
  backupWarningText,
  contentsText,
  pauseText,
  volumeLabel,
  isOpenStatus,
  scopeLabels,
  statusLabels,
} from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type { BackupDetail, BackupRestore } from '../backup-manager.types';

/** Facts, notes, contents and the live log of one backup or restore. */
@Component({
  selector: 'framework-backup-details-modal',
  standalone: true,
  imports: [
    FpcAlertComponent,
    FpcItemCardComponent,
    FpcKeyValueListComponent,
    FpcModalComponent,
    FpcProgressComponent,
    LogOutputComponent,
  ],
  providers: [DatePipe],
  templateUrl: './backup-details-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupDetailsModalComponent {
  private readonly service = inject(BackupManagerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly date = inject(DatePipe);
  private readonly locale = inject(LOCALE_ID);

  readonly open = model(false);
  /** Which entry to show. */
  readonly kind = input.required<'backup' | 'restore'>();
  readonly entryId = input.required<string>();
  readonly adminMode = input(false);

  readonly statuses = statusLabels();
  readonly scopes = scopeLabels();
  readonly t = {
    backup: $localize`:@@featureBackups-backupDetails:Backup`,
    restore: $localize`:@@featureBackups-restoreDetails:Restore`,
    overview: $localize`:@@featureBackups-overview:Overview`,
    status: $localize`:@@featureBackups-status:Status`,
    service: $localize`:@@featureBackups-service:Service`,
    source: $localize`:@@featureBackups-sourceService:Backup of`,
    plan: $localize`:@@featureBackups-plan:Plan`,
    target: $localize`:@@featureBackups-target:Target`,
    contents: $localize`:@@featureBackups-contents:Contents`,
    mode: $localize`:@@featureBackups-mode:Method`,
    incremental: $localize`:@@featureBackups-modeIncremental:Incremental`,
    full: $localize`:@@featureBackups-modeFull:Full`,
    safety: $localize`:@@featureBackups-safety:Before a restore`,
    size: $localize`:@@featureBackups-size:Size`,
    added: $localize`:@@featureBackups-added:New data stored`,
    files: $localize`:@@featureBackups-files:Files`,
    paused: $localize`:@@featureBackups-paused:Containers paused`,
    started: $localize`:@@featureBackups-started:Started`,
    finished: $localize`:@@featureBackups-finished:Finished`,
    system: $localize`:@@featureBackups-system:Operating system`,
    folder: $localize`:@@featureBackups-restoreFolder:Folder`,
    projects: $localize`:@@featureBackups-projects:Compose projects`,
    volumes: $localize`:@@featureBackups-volumes:Docker volumes`,
    databases: $localize`:@@featureBackups-databases:Database exports`,
    notes: $localize`:@@featureBackups-notes:Notes`,
    log: $localize`:@@featureBackups-log:Log`,
  };

  readonly backup = signal<BackupDetail | null>(null);
  readonly restore = signal<BackupRestore | null>(null);
  readonly error = signal<string | null>(null);
  private request: Subscription | null = null;

  readonly entry = computed(() => (this.kind() === 'backup' ? this.backup() : this.restore()));
  readonly title = computed(() => {
    const name = this.entry()?.serviceName;

    return `${this.kind() === 'backup' ? this.t.backup : this.t.restore}${name ? `: ${name}` : ''}`;
  });
  readonly running = computed(() => {
    const status = this.entry()?.status;

    return status !== undefined && isOpenStatus(status);
  });
  readonly progress = computed(() => (this.running() ? (this.backup()?.progress ?? null) : null));
  readonly reason = computed(() => backupReasonText(this.entry()?.error));
  readonly notes = computed(() => (this.entry()?.warnings ?? []).map(backupWarningText));

  readonly facts = computed<FpcKeyValueItem[]>(() => {
    const backup = this.kind() === 'backup' ? this.backup() : null;
    const restore = this.kind() === 'restore' ? this.restore() : null;
    const entry = backup ?? restore;

    if (!entry) return [];

    return [
      { key: 'status', label: this.t.status, value: this.statuses[entry.status] },
      { key: 'service', label: this.t.service, value: entry.serviceName },
      ...(backup
        ? [
            {
              key: 'plan',
              label: this.t.plan,
              value: backup.kind === 'safety' ? this.t.safety : backup.planName,
            },
            { key: 'target', label: this.t.target, value: backup.targetName },
            { key: 'contents', label: this.t.contents, value: contentsText(backup.contents) },
            { key: 'mode', label: this.t.mode, value: backup.mode === 'full' ? this.t.full : this.t.incremental },
            { key: 'size', label: this.t.size, value: bytes(backup.bytesTotal) },
            { key: 'added', label: this.t.added, value: bytes(backup.bytesAdded) },
            { key: 'files', label: this.t.files, value: backup.filesTotal?.toLocaleString(this.locale) ?? null },
            ...(backup.pausedSeconds
              ? [{ key: 'paused', label: this.t.paused, value: pauseText(backup.pausedSeconds) }]
              : []),
            {
              key: 'system',
              label: this.t.system,
              value: [backup.system?.id, backup.system?.version].filter(Boolean).join(' ') || null,
            },
          ]
        : []),
      ...(restore
        ? [
            { key: 'source', label: this.t.source, value: restore.sourceServiceName },
            { key: 'contents', label: this.t.contents, value: this.scopes[restore.selection.scope] },
            ...(restore.selection.folder
              ? [{ key: 'folder', label: this.t.folder, value: restore.selection.folder, mono: true }]
              : []),
          ]
        : []),
      { key: 'started', label: this.t.started, value: this.date.transform(entry.startedAt, 'medium') },
      { key: 'finished', label: this.t.finished, value: this.date.transform(entry.finishedAt, 'medium') },
    ];
  });

  readonly contents = computed<FpcKeyValueItem[]>(() => {
    const restore = this.kind() === 'restore' ? this.restore() : null;

    if (restore) {
      return restore.selection.scope === 'server' || restore.selection.scope === 'dump'
        ? []
        : [
            {
              key: 'entries',
              label: this.scopes[restore.selection.scope],
              value: restore.selection.entries.join(', '),
            },
          ];
    }

    const backup = this.backup();
    const list = (key: string, label: string, values: string[]) =>
      values.length > 0 ? [{ key, label, value: values.join(', ') }] : [];

    return backup
      ? [
          ...list(
            'projects',
            this.t.projects,
            backup.projects.map((project) => project.name),
          ),
          ...list(
            'volumes',
            this.t.volumes,
            backup.volumes.map((name) => volumeLabel(backup, name)),
          ),
          ...list(
            'dumps',
            this.t.databases,
            backup.dumps.map((dump) => dump.file),
          ),
        ]
      : [];
  });

  constructor() {
    effect(() => {
      const open = this.open();

      this.entryId();
      this.kind();
      untracked(() => {
        this.request?.unsubscribe();
        this.backup.set(null);
        this.restore.set(null);
        this.error.set(null);

        if (open) this.load();
      });
    });
  }

  private load(): void {
    const request: Observable<BackupDetail | BackupRestore> =
      this.kind() === 'backup'
        ? this.service.backup(this.entryId(), this.adminMode())
        : this.service.restoreDetail(this.entryId(), this.adminMode());

    this.request = request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (entry) => {
        if (this.kind() === 'backup') this.backup.set(entry as BackupDetail);
        else this.restore.set(entry as BackupRestore);

        if (isOpenStatus(entry.status)) {
          this.request = timer(BACKUPS_POLL_MS)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.load());
        }
      },
      error: (error: unknown) => this.error.set(backupErrorMessage(error)),
    });
  }
}

function bytes(value: number | null): string | null {
  return value === null ? null : formatMetricBytes(value);
}
