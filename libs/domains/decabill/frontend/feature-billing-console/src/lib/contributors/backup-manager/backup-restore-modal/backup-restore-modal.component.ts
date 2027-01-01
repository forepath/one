import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcCheckPickerRowDirective,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { formatMetricBytes } from '../../../service-detail-page/service-metrics-section/service-metrics.format';
import { backupErrorMessage, scopeLabels, volumeLabel } from '../backup-manager.labels';
import { BackupManagerService } from '../backup-manager.service';
import type {
  Backup,
  BackupBrowseEntry,
  BackupDetail,
  BackupRestoreInput,
  BackupRestoreScope,
  BackupServiceRow,
} from '../backup-manager.types';

/** What a backup offers to restore. */
export function restoreScopes(backup: BackupDetail): BackupRestoreScope[] {
  return [
    ...(backup.contents.entireServer ? (['server'] as const) : []),
    'files',
    ...(backup.projects.length > 0 ? (['projects'] as const) : []),
    ...(backup.volumes.length > 0 ? (['volumes'] as const) : []),
    ...(backup.dumps.length > 0 ? (['dump'] as const) : []),
  ];
}

export function parentFolder(path: string): string {
  return path.replace(/\/[^/]*$/, '') || '/';
}

/** Restores parts of a backup or the entire server to the same or another service of the customer. */
@Component({
  selector: 'framework-backup-restore-modal',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcCheckPickerRowDirective,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
  ],
  templateUrl: './backup-restore-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupRestoreModalComponent {
  private readonly service = inject(BackupManagerService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly backup = input.required<Backup>();
  readonly adminMode = input(false);
  readonly started = output<void>();

  readonly labels = scopeLabels();
  readonly t = {
    title: $localize`:@@featureBackups-restoreTitle:Restore backup`,
    what: $localize`:@@featureBackups-restoreWhat:What to restore`,
    where: $localize`:@@featureBackups-restoreWhere:Where to restore it`,
    destination: $localize`:@@featureBackups-destination:Service`,
    sameService: $localize`:@@featureBackups-sameService:backed-up service`,
    noDestination: $localize`:@@featureBackups-noDestination:No service with active backups is available. Enable Backups on a service first.`,
    files: $localize`:@@featureBackups-scopeFiles:Files and folders`,
    up: $localize`:@@featureBackups-folderUp:Parent folder`,
    openFolder: $localize`:@@featureBackups-openFolder:Open folder`,
    emptyFolder: $localize`:@@featureBackups-emptyFolder:This folder is empty.`,
    truncated: $localize`:@@featureBackups-truncated:Only the first 1000 entries are shown.`,
    selected: $localize`:@@featureBackups-selectedPaths:Selected`,
    projects: $localize`:@@featureBackups-projects:Compose projects`,
    volumes: $localize`:@@featureBackups-volumes:Docker volumes`,
    dumps: $localize`:@@featureBackups-databases:Database exports`,
    place: $localize`:@@featureBackups-place:Place`,
    original: $localize`:@@featureBackups-placeOriginal:Original place (existing files are replaced)`,
    otherFolder: $localize`:@@featureBackups-placeFolder:Another folder`,
    folder: $localize`:@@featureBackups-restoreFolder:Folder`,
    options: $localize`:@@featureBackups-options:Options`,
    importDatabases: $localize`:@@featureBackups-importDatabases:Import the database exports`,
    importHint: $localize`:@@featureBackups-importDatabasesHint:Recommended. Otherwise the copied database files are used as they are.`,
    overwrite: $localize`:@@featureBackups-overwrite:Replace projects and volumes that already exist`,
    safety: $localize`:@@featureBackups-safetyBackup:Back up what gets replaced first`,
    serverWarning: $localize`:@@featureBackups-serverWarning:The entire server is replaced with the state of this backup and restarts at the end. Applications are not available meanwhile. Network, boot and SSH settings of the server stay as they are. The destination needs the same operating system version.`,
    confirmServer: $localize`:@@featureBackups-confirmServer:Yes, replace everything on this server`,
    start: $localize`:@@featureBackups-startRestore:Start restore`,
    startedText: $localize`:@@featureBackups-restoreStarted:The restore has started. The Restores list shows its progress.`,
  };

  readonly detail = signal<BackupDetail | null>(null);
  readonly services = signal<BackupServiceRow[]>([]);
  readonly loaded = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly scope = signal<BackupRestoreScope>('files');
  readonly selected = signal<string[]>([]);
  readonly destination = signal('');

  readonly folder = signal('/');
  readonly entries = signal<BackupBrowseEntry[]>([]);
  readonly truncated = signal(false);
  readonly browsing = signal(false);
  readonly browseError = signal<string | null>(null);
  private browseRequest: Subscription | null = null;

  place: 'original' | 'folder' = 'original';
  targetFolder = '/root/restored';
  importDatabases = true;
  overwrite = false;
  safetyBackup = true;
  readonly confirmed = signal(false);

  readonly scopes = computed(() => {
    const detail = this.detail();

    return detail ? restoreScopes(detail) : [];
  });
  readonly browseItems = computed<FpcCheckPickerItem[]>(() =>
    this.entries().map((entry) => ({
      id: entry.path,
      label: entry.name,
      hint: entry.type === 'file' && entry.size !== null ? formatMetricBytes(entry.size) : null,
    })),
  );
  private readonly folders = computed(
    () => new Set(this.entries().flatMap((entry) => (entry.type === 'dir' ? [entry.path] : []))),
  );
  readonly pickerItems = computed<FpcCheckPickerItem[]>(() => {
    const detail = this.detail();

    switch (this.scope()) {
      case 'projects':
        return (detail?.projects ?? []).map((project) => ({
          id: project.name,
          label: project.name,
          hint: project.volumes.join(', ') || null,
        }));
      case 'volumes':
        return (detail?.volumes ?? []).map((name) => {
          const label = volumeLabel(detail, name);

          return { id: name, label, hint: label === name ? null : name };
        });
      case 'dump':
        return (detail?.dumps ?? []).map((dump) => ({ id: dump.id, label: dump.file, hint: dump.project }));
      default:
        return [];
    }
  });
  readonly canStart = computed(
    () =>
      !!this.destination() &&
      !this.busy() &&
      (this.scope() === 'server' ? this.confirmed() : this.selected().length > 0),
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const backup = this.backup();

      untracked(() => this.reset(backup));
    });
  }

  setScope(scope: BackupRestoreScope): void {
    this.scope.set(scope);
    this.selected.set([]);
    this.confirmed.set(false);
    this.place = 'original';

    if (scope === 'files') this.browse('/');
  }

  pickerLabel(): string {
    return { projects: this.t.projects, volumes: this.t.volumes, dump: this.t.dumps, files: '', server: '' }[
      this.scope()
    ];
  }

  isFolder(path: string): boolean {
    return this.folders().has(path);
  }

  toggle(path: string, checked: boolean): void {
    this.selected.update((current) =>
      checked ? [...current.filter((entry) => entry !== path), path] : current.filter((entry) => entry !== path),
    );
  }

  browse(path: string): void {
    this.browseRequest?.unsubscribe();
    this.folder.set(path);
    this.entries.set([]);
    this.browsing.set(true);
    this.browseError.set(null);
    this.browseRequest = this.service
      .browse(this.backup().id, path, null, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.browsing.set(false);
          this.entries.set(result.entries);
          this.truncated.set(result.truncated);
        },
        error: (error: unknown) => {
          this.browsing.set(false);
          this.browseError.set(backupErrorMessage(error));
        },
      });
  }

  browseUp(): void {
    this.browse(parentFolder(this.folder()));
  }

  start(): void {
    const scope = this.scope();
    const inFolder = scope === 'dump' || (scope === 'files' && this.place === 'folder');
    const input: BackupRestoreInput = {
      subscriptionItemId: this.destination(),
      scope,
      entries: scope === 'server' ? [] : this.selected(),
      folder: inFolder ? this.targetFolder.trim() : null,
      importDatabases: this.importDatabases,
      overwrite: this.overwrite,
      safetyBackup: this.safetyBackup,
    };

    this.busy.set(true);
    this.error.set(null);
    this.service
      .restore(this.backup().id, input, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.open.set(false);
          this.notify.success(this.t.startedText);
          this.started.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(backupErrorMessage(error));
        },
      });
  }

  private reset(backup: Backup): void {
    this.detail.set(null);
    this.error.set(null);
    this.loaded.set(false);
    this.destination.set('');
    this.targetFolder = '/root/restored';
    this.overwrite = false;
    this.safetyBackup = true;
    this.service
      .services(this.adminMode(), backup.userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (services) => {
          this.services.set(services);
          this.loaded.set(true);
          this.destination.set(
            (services.find((entry) => entry.subscriptionItemId === backup.subscriptionItemId) ?? services[0])
              ?.subscriptionItemId ?? '',
          );
        },
        error: (error: unknown) => this.error.set(backupErrorMessage(error)),
      });
    this.service
      .backup(backup.id, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          this.detail.set(detail);
          this.importDatabases = !detail.containersStopped;
          this.setScope('files');
        },
        error: (error: unknown) => this.error.set(backupErrorMessage(error)),
      });
  }
}
