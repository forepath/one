import { CommonModule, formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcCheckPickerItem,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { appStoreErrorMessage } from '../application-store.labels';
import { ApplicationStoreService } from '../application-store.service';
import type { AppStoreRepository } from '../application-store.types';

interface RepositoryForm {
  name: string;
  url: string;
  ref: string;
  publicKeys: string;
  enabled: boolean;
  publicListing: boolean;
  /** Null: every app. */
  publicApps: string[] | null;
}

const emptyForm = (): RepositoryForm => ({
  name: '',
  url: '',
  ref: 'main',
  publicKeys: '',
  enabled: true,
  publicListing: false,
  publicApps: null,
});

/**
 * Template repositories (admin `/administration/extensions/template-repositories`): the default repository (URL and
 * branch from the settings) and added ones, with their signing keys, sync state and resolved commit.
 */
@Component({
  selector: 'framework-app-store-repositories-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './app-store-repositories-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreRepositoriesPageComponent implements OnInit {
  private readonly service = inject(ApplicationStoreService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);

  readonly t = {
    title: $localize`:@@featureAppStore-repositoriesTitle:Template repositories`,
    search: $localize`:@@featureAppStore-search:Search`,
    add: $localize`:@@featureAppStore-addRepository:Add repository`,
    edit: $localize`:@@featureAppStore-editRepository:Edit repository`,
    sync: $localize`:@@featureAppStore-syncRepository:Fetch now`,
    delete: $localize`:@@featureAppStore-deleteRepository:Remove repository`,
    deleteText: $localize`:@@featureAppStore-deleteRepositoryText:Its templates leave the store. Installations from it must be removed first.`,
    empty: $localize`:@@featureAppStore-noRepositories:No repositories yet.`,
    colName: $localize`:@@featureAppStore-colName:Name`,
    colUrl: $localize`:@@featureAppStore-colUrl:Repository`,
    colStatus: $localize`:@@featureAppStore-colStatus:Status`,
    colApps: $localize`:@@featureAppStore-colApps:Applications`,
    colCommit: $localize`:@@featureAppStore-colCommit:Commit`,
    colSynced: $localize`:@@featureAppStore-colSynced:Last fetched`,
    default: $localize`:@@featureAppStore-defaultRepository:Default`,
    trusted: $localize`:@@featureAppStore-trusted:Trusted`,
    details: $localize`:@@featureAppStore-repositoryDetails:Repository`,
    name: $localize`:@@featureAppStore-name:Name`,
    url: $localize`:@@featureAppStore-repositoryUrl:Git URL`,
    urlHint: $localize`:@@featureAppStore-repositoryUrlHint:https or SSH (git@host:path). SSH needs the SSH key of the environment.`,
    ref: $localize`:@@featureAppStore-repositoryRef:Branch or tag`,
    keys: $localize`:@@featureAppStore-repositoryKeys:Signing keys (Ed25519, PEM)`,
    keysHint: $localize`:@@featureAppStore-repositoryKeysHint:The repository's index.yaml must be signed with one of these keys; unsigned or differently signed repositories are not fetched.`,
    keysFromSettings: $localize`:@@featureAppStore-keysFromSettings:The keys of the default repository are set in the settings (Application Store).`,
    defaultFromSettings: $localize`:@@featureAppStore-defaultFromSettings:URL and branch of the default repository are set in the settings (Application Store).`,
    enabled: $localize`:@@featureAppStore-repositoryEnabled:Enabled`,
    public: $localize`:@@featureAppStore-publicBadge:Public`,
    publicList: $localize`:@@featureAppStore-publicList:Public list`,
    publicListing: $localize`:@@featureAppStore-publicListing:List the applications publicly, for example on a website`,
    publicAll: $localize`:@@featureAppStore-publicAll:List every application`,
    publicApps: $localize`:@@featureAppStore-publicApps:Listed applications`,
    cancel: $localize`:@@featureAppStore-cancel:Cancel`,
    save: $localize`:@@featureAppStore-save:Save`,
    synced: $localize`:@@featureAppStore-repositorySynced:The repository was fetched.`,
    saved: $localize`:@@featureAppStore-repositorySaved:The repository was saved.`,
    statusOk: $localize`:@@featureAppStore-repoOk:Verified`,
    statusPending: $localize`:@@featureAppStore-repoPending:Not fetched yet`,
    statusError: $localize`:@@featureAppStore-repoError:Fetch failed`,
    statusUntrusted: $localize`:@@featureAppStore-repoUntrusted:No signing key`,
    statusDisabled: $localize`:@@featureAppStore-repoDisabled:Disabled`,
  };

  readonly rows = signal<AppStoreRepository[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly modalOpen = signal(false);
  readonly confirmOpen = signal(false);
  readonly editing = signal<AppStoreRepository | null>(null);
  readonly busy = signal(false);
  readonly modalError = signal<string | null>(null);
  form = emptyForm();
  readonly appItems = computed<FpcCheckPickerItem[]>(() =>
    (this.editing()?.appNames ?? []).map((name) => ({ id: name, label: name })),
  );

  readonly columns: FpcTableColumn<AppStoreRepository>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    { id: 'url', label: this.t.colUrl, value: (row) => `${row.url} (${row.ref})`, mono: true, priority: 2 },
    {
      id: 'status',
      label: this.t.colStatus,
      type: 'state',
      value: (row) => this.statusLabel(row),
      state: (row) => ({
        label: row.error ? `${this.statusLabel(row)}: ${row.error}` : this.statusLabel(row),
        tone:
          row.status === 'ok'
            ? 'success'
            : row.status === 'error'
              ? 'danger'
              : row.status === 'disabled'
                ? 'neutral'
                : 'warning',
      }),
    },
    { id: 'apps', label: this.t.colApps, value: (row) => `${row.installable} / ${row.versions}`, align: 'end' },
    {
      id: 'commit',
      label: this.t.colCommit,
      value: (row) => row.resolvedCommit?.slice(0, 12) ?? '',
      mono: true,
      priority: 3,
    },
    {
      id: 'synced',
      label: this.t.colSynced,
      value: (row) => (row.lastSuccessAt ? formatDate(row.lastSuccessAt, 'medium', this.locale) : ''),
      priority: 3,
    },
  ];

  readonly rowMenu = (row: AppStoreRepository): FpcMenuItem[] => [
    { id: 'sync', label: this.t.sync, icon: 'arrow-repeat', disabled: !row.enabled },
    { id: 'edit', label: this.t.edit, icon: 'pencil' },
    ...(row.isDefault
      ? []
      : [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true }]),
  ];

  ngOnInit(): void {
    this.reload();
  }

  statusLabel(row: AppStoreRepository): string {
    return {
      ok: this.t.statusOk,
      pending: this.t.statusPending,
      error: this.t.statusError,
      untrusted: this.t.statusUntrusted,
      disabled: this.t.statusDisabled,
    }[row.status];
  }

  reload(): void {
    this.loading.set(true);
    this.service
      .repositories()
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

  openCreate(): void {
    this.editing.set(null);
    this.form = emptyForm();
    this.modalError.set(null);
    this.modalOpen.set(true);
  }

  onRowAction(row: AppStoreRepository, action: string): void {
    if (action === 'sync') {
      this.service
        .syncRepository(row.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (result) => {
            if (result.status === 'ok') this.notify.success(this.t.synced);
            else this.notify.error(result.error ?? this.statusLabel({ ...row, status: result.status }));

            this.reload();
          },
          error: (error: unknown) => this.notify.error(appStoreErrorMessage(error)),
        });
    } else if (action === 'edit') {
      this.editing.set(row);
      this.form = {
        name: row.name,
        url: row.url,
        ref: row.ref,
        publicKeys: row.keysFromSettings ? '' : row.publicKeys,
        enabled: row.enabled,
        publicListing: row.publicListing,
        publicApps: row.publicApps,
      };
      this.modalError.set(null);
      this.modalOpen.set(true);
    } else if (action === 'delete') {
      this.editing.set(row);
      this.confirmOpen.set(true);
    }
  }

  /** Switching to a selection starts with every app picked. */
  setPublicAll(all: boolean): void {
    this.form.publicApps = all ? null : (this.editing()?.appNames ?? []);
  }

  save(): void {
    const editing = this.editing();
    const request = editing
      ? this.service.changeRepository(editing.id, {
          ...(editing.isDefault ? {} : { url: this.form.url.trim(), ref: this.form.ref.trim() }),
          ...(editing.keysFromSettings ? {} : { publicKeys: this.form.publicKeys }),
          enabled: this.form.enabled,
          publicListing: this.form.publicListing,
          publicApps: this.form.publicApps,
        })
      : this.service.createRepository({
          name: this.form.name.trim(),
          url: this.form.url.trim(),
          ref: this.form.ref.trim(),
          publicKeys: this.form.publicKeys,
          enabled: this.form.enabled,
          publicListing: this.form.publicListing,
        });

    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.modalOpen.set(false);
        this.notify.success(this.t.saved);
        this.reload();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.modalError.set(appStoreErrorMessage(error));
      },
    });
  }

  confirmDelete(): void {
    const row = this.editing();

    this.confirmOpen.set(false);

    if (!row) return;

    this.service
      .deleteRepository(row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.reload(),
        error: (error: unknown) => this.notify.error(appStoreErrorMessage(error)),
      });
  }
}
