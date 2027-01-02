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
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { LogOutputComponent } from '@forepath/decabill/frontend/ui-server-resources';
import {
  FpcAlertComponent,
  FpcItemCardComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcProgressComponent,
  type FpcKeyValueItem,
} from '@forepath/shared/frontend/ui-components';

import { backupReasonText } from '../../labels/backup-errors.labels';
import { statusLabels, scopeLabels, contentsText, pauseText } from '../../labels/backup-manager.labels';
import { backupWarningText } from '../../labels/backup-warnings.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import { volumeLabel, formatBytes } from '../../utils/backup-format.utils';
import { isOpenStatus } from '../../utils/backup-status.utils';

function bytes(value: number | null): string | null {
  return value === null ? null : formatBytes(value);
}

/** Facts, notes, contents and the live log of one backup or restore. */
@Component({
  selector: 'decabill-backup-details-modal',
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
  private readonly facade = inject(BackupManagerFacade);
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
    backup: $localize`:@@backup-manager-backupDetails:Backup`,
    restore: $localize`:@@backup-manager-restoreDetails:Restore`,
    overview: $localize`:@@backup-manager-overview:Overview`,
    status: $localize`:@@backup-manager-status:Status`,
    service: $localize`:@@backup-manager-service:Service`,
    source: $localize`:@@backup-manager-sourceService:Backup of`,
    plan: $localize`:@@backup-manager-plan:Plan`,
    target: $localize`:@@backup-manager-target:Target`,
    contents: $localize`:@@backup-manager-contents:Contents`,
    mode: $localize`:@@backup-manager-mode:Method`,
    incremental: $localize`:@@backup-manager-modeIncremental:Incremental`,
    full: $localize`:@@backup-manager-modeFull:Full`,
    safety: $localize`:@@backup-manager-safety:Before a restore`,
    size: $localize`:@@backup-manager-size:Size`,
    added: $localize`:@@backup-manager-added:New data stored`,
    files: $localize`:@@backup-manager-files:Files`,
    paused: $localize`:@@backup-manager-paused:Containers paused`,
    started: $localize`:@@backup-manager-started:Started`,
    finished: $localize`:@@backup-manager-finished:Finished`,
    system: $localize`:@@backup-manager-system:Operating system`,
    folder: $localize`:@@backup-manager-restoreFolder:Folder`,
    projects: $localize`:@@backup-manager-projects:Compose projects`,
    volumes: $localize`:@@backup-manager-volumes:Docker volumes`,
    databases: $localize`:@@backup-manager-databases:Database exports`,
    notes: $localize`:@@backup-manager-notes:Notes`,
    log: $localize`:@@backup-manager-log:Log`,
  };

  readonly backup = toSignal(this.facade.value$('backup'), { initialValue: null });
  readonly restore = toSignal(this.facade.value$('restore'), { initialValue: null });
  private readonly backupError = toSignal(this.facade.error$('backup'), { initialValue: null });
  private readonly restoreError = toSignal(this.facade.error$('restore'), { initialValue: null });
  readonly error = computed(() => (this.kind() === 'backup' ? this.backupError() : this.restoreError()));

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
    const list = (key: string, label: string, values: string[]): FpcKeyValueItem[] =>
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
      const id = this.entryId();
      const kind = this.kind();

      untracked(() => {
        this.facade.closeView('details');

        if (open) this.facade.load({ kind, id, admin: this.adminMode() });
      });
    });
    inject(DestroyRef).onDestroy(() => this.facade.closeView('details'));
  }
}
