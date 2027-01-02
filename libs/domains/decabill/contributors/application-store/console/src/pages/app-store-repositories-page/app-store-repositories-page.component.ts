import { formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, LOCALE_ID, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { AppRepositoryModalComponent } from '../../components/app-repository-modal/app-repository-modal.component';
import { appStoreErrorMessage } from '../../labels/app-store-errors.labels';
import { AppRepositoriesFacade } from '../../state/app-repositories/app-repositories.facade';
import type { AppStoreRepository } from '../../types/application-store.types';

/**
 * Template repositories (admin `/administration/extensions/template-repositories`): the default repository (URL and
 * branch from the settings) and added ones, with their signing keys, sync state and resolved commit.
 */
@Component({
  selector: 'decabill-app-store-repositories-page',
  imports: [
    AppRepositoryModalComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './app-store-repositories-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppStoreRepositoriesPageComponent implements OnInit {
  private readonly facade = inject(AppRepositoriesFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);

  readonly t = {
    title: $localize`:@@application-store-repositoriesTitle:Template repositories`,
    search: $localize`:@@application-store-search:Search`,
    add: $localize`:@@application-store-addRepository:Add repository`,
    edit: $localize`:@@application-store-editRepository:Edit repository`,
    sync: $localize`:@@application-store-syncRepository:Fetch now`,
    delete: $localize`:@@application-store-deleteRepository:Remove repository`,
    deleteText: $localize`:@@application-store-deleteRepositoryText:Its templates leave the store. Installations from it must be removed first.`,
    empty: $localize`:@@application-store-noRepositories:No repositories yet.`,
    colName: $localize`:@@application-store-colName:Name`,
    colUrl: $localize`:@@application-store-colUrl:Repository`,
    colStatus: $localize`:@@application-store-colStatus:Status`,
    colApps: $localize`:@@application-store-colApps:Applications`,
    colCommit: $localize`:@@application-store-colCommit:Commit`,
    colSynced: $localize`:@@application-store-colSynced:Last fetched`,
    default: $localize`:@@application-store-defaultRepository:Default`,
    trusted: $localize`:@@application-store-trusted:Trusted`,
    public: $localize`:@@application-store-publicBadge:Public`,
    synced: $localize`:@@application-store-repositorySynced:The repository was fetched.`,
    statusOk: $localize`:@@application-store-repoOk:Verified`,
    statusPending: $localize`:@@application-store-repoPending:Not fetched yet`,
    statusError: $localize`:@@application-store-repoError:Fetch failed`,
    statusUntrusted: $localize`:@@application-store-repoUntrusted:No signing key`,
    statusDisabled: $localize`:@@application-store-repoDisabled:Disabled`,
  };

  readonly rows = signal<AppStoreRepository[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly modalOpen = signal(false);
  readonly confirmOpen = signal(false);
  readonly editing = signal<AppStoreRepository | null>(null);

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
    this.facade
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
    this.modalOpen.set(true);
  }

  onRowAction(row: AppStoreRepository, action: string): void {
    if (action === 'sync') {
      this.facade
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
      this.modalOpen.set(true);
    } else if (action === 'delete') {
      this.editing.set(row);
      this.confirmOpen.set(true);
    }
  }

  confirmDelete(): void {
    const row = this.editing();

    this.confirmOpen.set(false);

    if (!row) return;

    this.facade
      .deleteRepository(row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.reload(),
        error: (error: unknown) => this.notify.error(appStoreErrorMessage(error)),
      });
  }
}
