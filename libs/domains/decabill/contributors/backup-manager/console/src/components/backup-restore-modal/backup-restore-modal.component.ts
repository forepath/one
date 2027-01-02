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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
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
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { scopeLabels } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type {
  Backup,
  BackupRestoreInput,
  BackupRestoreScope,
  BackupServiceRow,
} from '../../types/backup-manager.types';
import { volumeLabel, formatBytes } from '../../utils/backup-format.utils';
import { restoreScopes, parentFolder } from '../../utils/backup-restore.utils';

/** Restores parts of a backup or the entire server to the same or another service of the customer. */
@Component({
  selector: 'decabill-backup-restore-modal',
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
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly open = model(false);
  readonly backup = input.required<Backup>();
  readonly adminMode = input(false);
  readonly started = output<void>();

  readonly labels = scopeLabels();
  readonly t = {
    title: $localize`:@@backup-manager-restoreTitle:Restore backup`,
    what: $localize`:@@backup-manager-restoreWhat:What to restore`,
    where: $localize`:@@backup-manager-restoreWhere:Where to restore it`,
    destination: $localize`:@@backup-manager-destination:Service`,
    sameService: $localize`:@@backup-manager-sameService:backed-up service`,
    noDestination: $localize`:@@backup-manager-noDestination:No service with active backups is available. Enable Backups on a service first.`,
    files: $localize`:@@backup-manager-scopeFiles:Files and folders`,
    up: $localize`:@@backup-manager-folderUp:Parent folder`,
    openFolder: $localize`:@@backup-manager-openFolder:Open folder`,
    emptyFolder: $localize`:@@backup-manager-emptyFolder:This folder is empty.`,
    truncated: $localize`:@@backup-manager-truncated:Only the first 1000 entries are shown.`,
    selected: $localize`:@@backup-manager-selectedPaths:Selected`,
    projects: $localize`:@@backup-manager-projects:Compose projects`,
    volumes: $localize`:@@backup-manager-volumes:Docker volumes`,
    dumps: $localize`:@@backup-manager-databases:Database exports`,
    place: $localize`:@@backup-manager-place:Place`,
    original: $localize`:@@backup-manager-placeOriginal:Original place (existing files are replaced)`,
    otherFolder: $localize`:@@backup-manager-placeFolder:Another folder`,
    folder: $localize`:@@backup-manager-restoreFolder:Folder`,
    options: $localize`:@@backup-manager-options:Options`,
    importDatabases: $localize`:@@backup-manager-importDatabases:Import the database exports`,
    importHint: $localize`:@@backup-manager-importDatabasesHint:Recommended. Otherwise the copied database files are used as they are.`,
    overwrite: $localize`:@@backup-manager-overwrite:Replace projects and volumes that already exist`,
    safety: $localize`:@@backup-manager-safetyBackup:Back up what gets replaced first`,
    serverWarning: $localize`:@@backup-manager-serverWarning:The entire server is replaced with the state of this backup and restarts at the end. Applications are not available meanwhile. Network, boot and SSH settings of the server stay as they are. The destination needs the same operating system version.`,
    confirmServer: $localize`:@@backup-manager-confirmServer:Yes, replace everything on this server`,
    start: $localize`:@@backup-manager-startRestore:Start restore`,
    startedText: $localize`:@@backup-manager-restoreStarted:The restore has started. The Restores list shows its progress.`,
  };

  readonly detail = toSignal(this.facade.value$('restorable'), { initialValue: null });
  private readonly destinations = toSignal(this.facade.value$('services'), { initialValue: null });
  readonly services = computed(() => this.destinations() ?? []);
  readonly loaded = computed(() => this.destinations() !== null);
  private readonly detailError = toSignal(this.facade.error$('restorable'), { initialValue: null });
  private readonly servicesError = toSignal(this.facade.error$('services'), { initialValue: null });
  private readonly startError = signal<string | null>(null);
  readonly error = computed(() => this.startError() ?? this.detailError() ?? this.servicesError());
  readonly busy = toSignal(this.facade.busy$('startRestore'), { initialValue: false });
  readonly scope = signal<BackupRestoreScope>('files');
  readonly selected = signal<string[]>([]);
  readonly destination = signal('');

  readonly folder = signal('/');
  private readonly content = toSignal(this.facade.value$('folder'), { initialValue: null });
  readonly entries = computed(() => this.content()?.entries ?? []);
  readonly truncated = computed(() => this.content()?.truncated ?? false);
  readonly browsing = toSignal(this.facade.loading$('folder'), { initialValue: false });
  readonly browseError = toSignal(this.facade.error$('folder'), { initialValue: null });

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
      hint: entry.type === 'file' && entry.size !== null ? formatBytes(entry.size) : null,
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
    this.facade
      .loaded$('services')
      .pipe(takeUntilDestroyed())
      .subscribe((services) => this.chooseDestination(services));
    this.facade
      .loaded$('restorable')
      .pipe(takeUntilDestroyed())
      .subscribe((detail) => {
        this.importDatabases = !detail.containersStopped;
        this.setScope('files');
      });
    this.facade
      .changed$('startRestore')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.open.set(false);
        this.notify.success(this.t.startedText);
        this.started.emit();
      });
    this.facade
      .refused$('startRestore')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.startError.set(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('restoreForm'));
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
    this.folder.set(path);
    this.facade.load({ kind: 'folder', backupId: this.backup().id, path, admin: this.adminMode() }, { reset: true });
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

    this.startError.set(null);
    this.facade.change({ kind: 'startRestore', backupId: this.backup().id, input, admin: this.adminMode() });
  }

  /** The service that was backed up, if it can take a restore. */
  private chooseDestination(services: readonly BackupServiceRow[]): void {
    const { subscriptionItemId } = this.backup();

    this.destination.set(
      (services.find((entry) => entry.subscriptionItemId === subscriptionItemId) ?? services[0])?.subscriptionItemId ??
        '',
    );
  }

  private reset(backup: Backup): void {
    const admin = this.adminMode();

    this.startError.set(null);
    this.destination.set('');
    this.targetFolder = '/root/restored';
    this.overwrite = false;
    this.safetyBackup = true;
    this.facade.closeView('restoreForm');
    this.facade.load({ kind: 'services', userId: backup.userId, admin });
    this.facade.load({ kind: 'restorable', id: backup.id, admin });
  }
}
