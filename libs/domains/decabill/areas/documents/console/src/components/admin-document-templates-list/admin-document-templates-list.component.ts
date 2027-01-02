import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DOCUMENT_AUTHORING_AREA, type DocumentLanguage, type DocumentTemplateListItem } from '@decabill/documents-api';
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
  FpcItemCardComponent,
  type FpcMenuItem,
  FpcModalComponent,
  FpcModalFooterDirective,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { filter, skip, type Observable } from 'rxjs';

import {
  documentAuthoringState,
  documentLanguagesLabel,
  documentVersionLabel,
} from '../../labels/document-authoring.labels';
import { AdminDocumentTemplatesFacade } from '../../state/admin-document-templates/admin-document-templates.facade';
import { DocumentTemplateFilesFacade } from '../../state/document-template-files/document-template-files.facade';
import { consoleOutputLanguage } from '../../utils/console-language.utils';
import { emptyTemplateDefinition } from '../../utils/document-editor.utils';
import { documentRequestErrorMessage } from '../../utils/request-errors.utils';
import { DocumentVersionsDialogComponent } from '../document-versions-dialog/document-versions-dialog.component';

/** Templates tab of Administration, Documents: list, create, publish, archive, versions. */
@Component({
  selector: 'framework-admin-document-templates-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    DocumentVersionsDialogComponent,
  ],
  templateUrl: './admin-document-templates-list.component.html',
})
export class AdminDocumentTemplatesListComponent {
  private readonly facade = inject(AdminDocumentTemplatesFacade);
  private readonly files = inject(DocumentTemplateFilesFacade);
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
    { url: 'tpl-', filters: () => this.includeArchived() },
  );
  readonly items = toSignal(this.facade.getItems$(), { initialValue: [] as DocumentTemplateListItem[] });
  readonly total = toSignal(this.facade.getTotal$(), { initialValue: 0 });
  readonly loading = toSignal(this.facade.getLoading$(), { initialValue: false });
  readonly creating = toSignal(this.facade.getCreating$(), { initialValue: false });
  readonly error = toSignal(this.facade.getError$(), { initialValue: null });
  readonly versions = toSignal(this.facade.getVersions$(), { initialValue: [] });
  readonly versionsLoading = toSignal(this.facade.getVersionsLoading$(), { initialValue: false });
  readonly isAdmin = toSignal(this.authFacade.canAccessAdminOnlyAdministration$, { initialValue: false });
  readonly createOpen = signal(false);
  readonly createName = signal('');
  readonly createDescription = signal('');
  readonly versionsOpen = signal(false);
  readonly versionsTitle = signal('');
  readonly versionsTemplateId = signal<string | null>(null);
  private awaitingCreate = false;
  readonly listLabel = $localize`:@@documents-templates-title:Templates`;
  readonly searchPlaceholder = $localize`:@@documents-templates-search:Search templates`;
  readonly createLabel = $localize`:@@documents-templates-create:Create template`;
  readonly showArchivedLabel = $localize`:@@documents-authoring-showArchived:Show archived`;
  readonly emptyText = $localize`:@@documents-templates-empty:No templates yet.`;
  readonly publishLabel = $localize`:@@documents-authoring-publish:Publish`;
  readonly versionsLabel = $localize`:@@documents-authoring-versions:Versions`;
  readonly unarchiveLabel = $localize`:@@documents-authoring-unarchive:Restore`;
  readonly specimenFailedText = $localize`:@@documents-authoring-specimenFailed:The specimen could not be downloaded.`;
  readonly columns: FpcTableColumn<DocumentTemplateListItem>[] = [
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
      () => $localize`:@@documents-authoring-templatePublishedToast:Template published.`,
    );
    feedback(this.facade.getArchiving$(), () => {
      const action = this.pendingArchive;

      this.pendingArchive = null;

      if (action === 'archive') return $localize`:@@documents-templates-archivedToast:Template archived.`;

      return action === 'unarchive' ? $localize`:@@documents-templates-restoredToast:Template restored.` : null;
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
        void this.router.navigate(['/administration/documents/templates', id]);
      });
  }

  readonly rowMenu = (row: DocumentTemplateListItem): FpcMenuItem[] => [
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
    this.createDescription.set('');
    this.createOpen.set(true);
  }

  submitCreate(): void {
    if (!this.canCreate()) return;

    this.awaitingCreate = true;
    this.facade.create({
      name: this.createName().trim(),
      description: this.createDescription().trim() || undefined,
      definition: emptyTemplateDefinition(consoleOutputLanguage()),
    });
  }

  open(row: DocumentTemplateListItem): void {
    void this.router.navigate(['/administration/documents/templates', row.id]);
  }

  onRowAction(row: DocumentTemplateListItem, action: string): void {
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

  openVersions(row: DocumentTemplateListItem): void {
    this.versionsTitle.set(`${this.versionsLabel}: ${row.name}`);
    this.versionsTemplateId.set(row.id);
    this.facade.loadVersions(row.id);
    this.versionsOpen.set(true);
  }

  downloadSpecimen(event: { versionId: string; language: DocumentLanguage }): void {
    const id = this.versionsTemplateId();
    const version = this.versions().find((entry) => entry.id === event.versionId);

    if (!id) return;

    this.files.downloadSpecimen(id, event.versionId, event.language).subscribe({
      next: (blob) =>
        saveFile(blob, `${version?.number ?? 'template'}-v${version?.version ?? ''}-${event.language}.pdf`),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.specimenFailedText)),
    });
  }
}
