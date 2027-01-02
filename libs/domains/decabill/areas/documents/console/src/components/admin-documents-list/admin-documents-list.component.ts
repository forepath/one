import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  type AdminDocumentListItem,
  DOCUMENT_VOID_REASON_MAX_LENGTH,
  DOCUMENTS_AREA,
  type DocumentStatus,
} from '@decabill/documents-api';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  DB_DL_DELETE,
  DB_DL_DOWNLOAD_PDF,
  DB_DL_OPEN,
  DB_DL_VOID,
  dbCopyIdItem,
} from '@forepath/decabill/frontend/ui-texts';
import { NotifyService, watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcItemCardComponent,
  type FpcMenuItem,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { liveReload } from '@forepath/shared/frontend/util-live';
import type { Observable } from 'rxjs';

import { ADMIN_DOCUMENT_STATUSES } from '../../constants/documents.constants';
import { adminDocumentState, adminDocumentStatusLabel } from '../../labels/admin-documents.labels';
import { documentLanguageLabel } from '../../labels/document-editor.labels';
import { AdminDocumentsFacade } from '../../state/admin-documents/admin-documents.facade';
import { DocumentFilesFacade } from '../../state/document-files/document-files.facade';
import { documentRequestErrorMessage } from '../../utils/request-errors.utils';
import { DocumentCreateModalComponent } from '../document-create-modal/document-create-modal.component';

/** Query parameters of the "New document" dialog (`?new=1&linkType=&targetId=&templateId=`). */
const CREATE_QUERY_KEYS = ['new', 'linkType', 'targetId', 'templateId'] as const;

/**
 * Documents list of Administration, Documents: status filter, create (dialog, also opened by
 * `?new=1&linkType=&targetId=&templateId=` from old `/administration/documents/new` links), download, void, delete.
 */
@Component({
  selector: 'framework-admin-documents-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcItemCardComponent,
    DocumentCreateModalComponent,
  ],
  templateUrl: './admin-documents-list.component.html',
})
export class AdminDocumentsListComponent {
  private readonly facade = inject(AdminDocumentsFacade);
  private readonly files = inject(DocumentFilesFacade);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  /** The row action that is running (names the success toast). */
  private pendingAction: 'void' | 'delete' | null = null;
  readonly status = signal<DocumentStatus | ''>('');
  readonly paging = fpcServerPaging(
    (query) =>
      this.facade.loadList({
        search: query.search,
        page: query.page,
        pageSize: query.pageSize,
        status: this.status() || null,
      }),
    { url: 'doc-', filters: () => this.status() },
  );
  readonly items = toSignal(this.facade.getItems$(), { initialValue: [] as AdminDocumentListItem[] });
  readonly total = toSignal(this.facade.getTotal$(), { initialValue: 0 });
  readonly loading = toSignal(this.facade.getLoading$(), { initialValue: false });
  readonly acting = toSignal(this.facade.getActing$(), { initialValue: false });
  readonly error = toSignal(this.facade.getError$(), { initialValue: null });
  private readonly createQuery = this.route.snapshot?.queryParamMap;
  readonly createOpen = signal(this.createQuery?.get('new') === '1');
  readonly createLinkType = signal<string | null>(this.createQuery?.get('linkType') ?? null);
  readonly createTargetId = signal<string | null>(this.createQuery?.get('targetId') ?? null);
  readonly createTemplateId = signal<string | null>(this.createQuery?.get('templateId') ?? null);
  readonly voidTarget = signal<AdminDocumentListItem | null>(null);
  readonly voidOpen = signal(false);
  readonly voidReason = signal('');
  readonly deleteTarget = signal<AdminDocumentListItem | null>(null);
  readonly deleteOpen = signal(false);
  readonly voidReasonMax = DOCUMENT_VOID_REASON_MAX_LENGTH;
  readonly voidReasonLabel = $localize`:@@documents-admin-voidReason:Reason`;
  readonly statuses = ADMIN_DOCUMENT_STATUSES.map((status) => ({
    id: status,
    label: adminDocumentStatusLabel(status),
  }));
  readonly listLabel = $localize`:@@documents-admin-listTitle:Documents`;
  readonly searchPlaceholder = $localize`:@@documents-admin-search:Search documents`;
  readonly createLabel = $localize`:@@documents-admin-create:Create document`;
  readonly statusFilterLabel = $localize`:@@documents-admin-statusFilter:Status`;
  readonly allStatusesLabel = $localize`:@@documents-admin-allStatuses:All statuses`;
  readonly emptyText = $localize`:@@documents-list-empty:No documents yet.`;
  readonly voidTitle = $localize`:@@documents-admin-voidTitle:Void document?`;
  readonly voidMessage = $localize`:@@documents-admin-voidMessage:The signing links stop working and every party is told. This cannot be undone.`;
  readonly deleteTitle = $localize`:@@documents-admin-deleteTitle:Delete draft?`;
  readonly deleteMessage = $localize`:@@documents-admin-deleteMessage:The draft and its links are removed.`;
  readonly downloadFailedText = $localize`:@@documents-admin-downloadFailed:The PDF could not be downloaded.`;
  readonly signedPdfLabel = $localize`:@@documents-admin-downloadSigned:Download signed PDF`;
  readonly voidLabel = DB_DL_VOID;
  readonly deleteLabel = DB_DL_DELETE;
  readonly columns: FpcTableColumn<AdminDocumentListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@documents-authoring-colStatus:Status`,
      type: 'state',
      state: (row) => adminDocumentState(row.status),
    },
    {
      id: 'number',
      label: $localize`:@@documents-authoring-colNumber:Number`,
      value: (row) => row.number,
      mono: true,
      priority: 1,
    },
    {
      id: 'title',
      label: $localize`:@@documents-admin-colTitle:Title`,
      value: (row) => row.title,
      required: true,
      priority: 1,
    },
    {
      id: 'language',
      label: $localize`:@@documents-admin-colLanguage:Language`,
      value: (row) => documentLanguageLabel(row.language),
      priority: 3,
    },
    {
      id: 'signers',
      label: $localize`:@@documents-admin-colSigners:Signed`,
      value: (row) => `${row.partyCounts.signed} / ${row.partyCounts.signers}`,
      align: 'end',
      priority: 2,
    },
    {
      id: 'sentAt',
      label: $localize`:@@documents-admin-colSent:Sent`,
      value: (row) => (row.sentAt ? formatBillingDateTime(row.sentAt) : ''),
      priority: 2,
    },
    {
      id: 'updatedAt',
      label: $localize`:@@documents-authoring-colUpdated:Updated`,
      value: (row) => formatBillingDateTime(row.updatedAt),
      priority: 3,
    },
  ];
  readonly canVoid = computed(() => this.voidReason().trim().length > 0 && !this.acting());

  constructor() {
    liveReload(DOCUMENTS_AREA, () => this.facade.reload(true));
    // Void / delete run from confirm dialogs that close at once: their outcome is a toast (`error` is for loads only).
    watchMutationFeedback({
      loading$: this.facade.getActing$(),
      error$: this.facade.getMutationError$(),
      notify: this.notify,
      destroyRef: this.destroyRef,
      success: () => this.actionSuccessMessage(),
    });
  }

  readonly rowMenu = (row: AdminDocumentListItem): FpcMenuItem[] => [
    { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
    ...(row.status === 'completed' ? [{ id: 'final', label: this.signedPdfLabel, icon: 'file-earmark-check' }] : []),
    ...(row.status !== 'draft' ? [{ id: 'content', label: DB_DL_DOWNLOAD_PDF, icon: 'file-earmark-pdf' }] : []),
    dbCopyIdItem(),
    ...(row.status === 'in_progress'
      ? [{ id: 'void', label: DB_DL_VOID, icon: 'slash-circle', danger: true, dividerBefore: true }]
      : []),
    ...(row.status === 'draft'
      ? [{ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];

  setStatus(status: string): void {
    this.status.set((status as DocumentStatus) || '');
  }

  create(): void {
    this.createLinkType.set(null);
    this.createTargetId.set(null);
    this.createTemplateId.set(null);
    this.createOpen.set(true);
  }

  /** The dialog closed: drop its query parameters (a reload must not open it again). */
  onCreateClosed(): void {
    const params = this.route.snapshot?.queryParamMap;

    if (!params || !CREATE_QUERY_KEYS.some((key) => params.has(key))) return;

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: Object.fromEntries(CREATE_QUERY_KEYS.map((key) => [key, null])),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  open(row: AdminDocumentListItem): void {
    void this.router.navigate(['/administration/documents', row.id]);
  }

  onRowAction(row: AdminDocumentListItem, action: string): void {
    switch (action) {
      case 'open':
        this.open(row);
        break;
      case 'content':
        this.download(this.files.downloadContent(row.id), `${row.number}.pdf`);
        break;
      case 'final':
        this.download(this.files.downloadFinal(row.id), `${row.number}-signed.pdf`);
        break;
      case 'void':
        this.voidTarget.set(row);
        this.voidReason.set('');
        this.voidOpen.set(true);
        break;
      case 'delete':
        this.deleteTarget.set(row);
        this.deleteOpen.set(true);
        break;
    }
  }

  confirmVoid(): void {
    const row = this.voidTarget();

    if (!row || !this.canVoid()) return;

    this.pendingAction = 'void';
    this.facade.void(row.id, this.voidReason().trim());
  }

  confirmDelete(): void {
    const row = this.deleteTarget();

    if (!row) return;

    this.pendingAction = 'delete';
    this.facade.delete(row.id);
  }

  private actionSuccessMessage(): string | null {
    const action = this.pendingAction;

    this.pendingAction = null;

    if (action === 'void') return $localize`:@@documents-admin-feedbackVoided:The document was voided.`;

    return action === 'delete' ? $localize`:@@documents-admin-deletedToast:Document deleted.` : null;
  }

  private download(source: Observable<Blob>, fileName: string): void {
    source.subscribe({
      next: (blob) => saveFile(blob, fileName),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.downloadFailedText)),
    });
  }
}
