import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DOCUMENT_AUTHORING_AREA, type DocumentBuildingBlockListItem } from '@decabill/documents-api';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_ARCHIVE, DB_DL_EDIT, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService, watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { filter, skip, type Observable } from 'rxjs';

import {
  documentAuthoringState,
  documentLanguagesLabel,
  documentVersionLabel,
} from '../../labels/document-authoring.labels';
import { AdminDocumentBlocksFacade } from '../../state/admin-document-blocks/admin-document-blocks.facade';
import { consoleOutputLanguage } from '../../utils/console-language.utils';
import { emptyBuildingBlockContent } from '../../utils/document-editor.utils';
import { DocumentVersionsDialogComponent } from '../document-versions-dialog/document-versions-dialog.component';

/** Building blocks tab of Administration, Documents: list, create, publish, archive, versions. */
@Component({
  selector: 'framework-admin-document-blocks-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormSwitchComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    DocumentVersionsDialogComponent,
  ],
  templateUrl: './admin-document-blocks-list.component.html',
})
export class AdminDocumentBlocksListComponent {
  private readonly facade = inject(AdminDocumentBlocksFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  /** The row archive action that is running (names the success toast). */
  private pendingArchive: 'archive' | 'unarchive' | null = null;
  private readonly notify = inject(NotifyService);
  readonly includeArchived = signal(false);
  readonly paging = fpcServerPaging(
    (query) =>
      this.facade.loadList({
        search: query.search,
        page: query.page,
        pageSize: query.pageSize,
        includeArchived: this.includeArchived(),
      }),
    { url: 'blk-', filters: () => this.includeArchived() },
  );
  readonly items = toSignal(this.facade.getItems$(), { initialValue: [] as DocumentBuildingBlockListItem[] });
  readonly total = toSignal(this.facade.getTotal$(), { initialValue: 0 });
  readonly loading = toSignal(this.facade.getLoading$(), { initialValue: false });
  readonly creating = toSignal(this.facade.getCreating$(), { initialValue: false });
  readonly error = toSignal(this.facade.getError$(), { initialValue: null });
  readonly versions = toSignal(this.facade.getVersions$(), { initialValue: [] });
  readonly versionsLoading = toSignal(this.facade.getVersionsLoading$(), { initialValue: false });
  readonly isAdmin = toSignal(this.authFacade.canAccessAdminOnlyAdministration$, { initialValue: false });
  readonly createOpen = signal(false);
  readonly createName = signal('');
  readonly createCategory = signal('');
  readonly createLocked = signal(true);
  readonly versionsOpen = signal(false);
  readonly versionsTitle = signal('');
  private awaitingCreate = false;
  readonly listLabel = $localize`:@@documents-blocks-title:Building blocks`;
  readonly searchPlaceholder = $localize`:@@documents-blocks-search:Search building blocks`;
  readonly createLabel = $localize`:@@documents-blocks-create:Create building block`;
  readonly showArchivedLabel = $localize`:@@documents-authoring-showArchived:Show archived`;
  readonly emptyText = $localize`:@@documents-blocks-empty:No building blocks yet.`;
  readonly publishLabel = $localize`:@@documents-authoring-publish:Publish`;
  readonly versionsLabel = $localize`:@@documents-authoring-versions:Versions`;
  readonly lockedLabel = $localize`:@@documents-blocks-locked:Locked in documents`;
  readonly unarchiveLabel = $localize`:@@documents-authoring-unarchive:Restore`;
  readonly columns: FpcTableColumn<DocumentBuildingBlockListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@documents-authoring-colStatus:Status`,
      type: 'state',
      state: documentAuthoringState,
    },
    {
      id: 'number',
      label: $localize`:@@documents-authoring-colNumber:Number`,
      value: (row) => row.number,
      mono: true,
      priority: 1,
    },
    {
      id: 'name',
      label: $localize`:@@documents-authoring-colName:Name`,
      value: (row) => row.name,
      required: true,
      priority: 1,
    },
    {
      id: 'category',
      label: $localize`:@@documents-blocks-colCategory:Category`,
      value: (row) => row.category ?? '',
      priority: 2,
    },
    {
      id: 'languages',
      label: $localize`:@@documents-authoring-colLanguages:Languages`,
      value: (row) => documentLanguagesLabel(row.languages),
      priority: 2,
    },
    {
      id: 'version',
      label: $localize`:@@documents-authoring-colVersion:Version`,
      value: (row) => documentVersionLabel(row.currentVersion),
      priority: 2,
    },
    {
      id: 'updatedAt',
      label: $localize`:@@documents-authoring-colUpdated:Updated`,
      value: (row) => formatBillingDateTime(row.updatedAt),
      priority: 3,
    },
  ];
  readonly canCreate = computed(() => this.createName().trim().length > 0 && !this.creating());

  constructor() {
    liveReload(DOCUMENT_AUTHORING_AREA, () => this.facade.reload(true));
    // The create dialog and the row actions show no inline error (`error` is for loads only): failures and finished
    // row actions are toasted.
    const feedback = (loading$: Observable<boolean>, success?: () => string | null): void =>
      watchMutationFeedback({
        loading$,
        error$: this.facade.getMutationError$(),
        notify: this.notify,
        destroyRef: this.destroyRef,
        success,
      });

    feedback(this.facade.getCreating$());
    feedback(
      this.facade.getPublishing$(),
      () => $localize`:@@documents-authoring-blockPublishedToast:Building block published.`,
    );
    feedback(this.facade.getArchiving$(), () => {
      const action = this.pendingArchive;

      this.pendingArchive = null;

      if (action === 'archive') return $localize`:@@documents-blocks-archivedToast:Building block archived.`;

      return action === 'unarchive' ? $localize`:@@documents-blocks-restoredToast:Building block restored.` : null;
    });

    this.facade
      .getLastCreatedId$()
      .pipe(
        skip(1),
        filter((id): id is string => !!id && this.awaitingCreate),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        this.awaitingCreate = false;
        this.createOpen.set(false);
        void this.router.navigate(['/administration/documents/building-blocks', id]);
      });
  }

  readonly rowMenu = (row: DocumentBuildingBlockListItem): FpcMenuItem[] => [
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    ...(this.isAdmin() && !row.archivedAt
      ? [
          {
            id: 'publish',
            label: this.publishLabel,
            icon: 'send-check',
            disabled: row.currentVersion > 0 && !row.hasUnpublishedChanges,
          },
        ]
      : []),
    { id: 'versions', label: this.versionsLabel, icon: 'clock-history', disabled: row.currentVersion === 0 },
    dbCopyIdItem(),
    row.archivedAt
      ? { id: 'unarchive', label: this.unarchiveLabel, icon: 'arrow-counterclockwise', dividerBefore: true }
      : { id: 'archive', label: DB_DL_ARCHIVE, icon: 'archive', danger: true, dividerBefore: true },
  ];

  toggleArchived(): void {
    this.includeArchived.update((value) => !value);
  }

  openCreate(): void {
    this.createName.set('');
    this.createCategory.set('');
    this.createLocked.set(true);
    this.createOpen.set(true);
  }

  submitCreate(): void {
    if (!this.canCreate()) return;

    this.awaitingCreate = true;
    this.facade.create({
      name: this.createName().trim(),
      category: this.createCategory().trim() || undefined,
      locked: this.createLocked(),
      content: emptyBuildingBlockContent(consoleOutputLanguage()),
    });
  }

  open(row: DocumentBuildingBlockListItem): void {
    void this.router.navigate(['/administration/documents/building-blocks', row.id]);
  }

  onRowAction(row: DocumentBuildingBlockListItem, action: string): void {
    switch (action) {
      case 'edit':
        this.open(row);
        break;
      case 'publish':
        this.facade.publish(row.id);
        break;
      case 'versions':
        this.openVersions(row);
        break;
      case 'archive':
        this.pendingArchive = 'archive';
        this.facade.archive(row.id);
        break;
      case 'unarchive':
        this.pendingArchive = 'unarchive';
        this.facade.unarchive(row.id);
        break;
    }
  }

  openVersions(row: DocumentBuildingBlockListItem): void {
    this.versionsTitle.set(`${this.versionsLabel}: ${row.name}`);
    this.facade.loadVersions(row.id);
    this.versionsOpen.set(true);
  }
}
