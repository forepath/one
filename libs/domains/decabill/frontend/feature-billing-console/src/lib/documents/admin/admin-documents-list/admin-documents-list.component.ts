import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ADMIN_DOCUMENT_STATUSES,
  AdminDocumentsFacade,
  AdminDocumentsService,
  DOCUMENT_VOID_REASON_MAX_LENGTH,
  type AdminDocumentListItem,
  type AdminDocumentStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import {
  DB_DL_DELETE,
  DB_DL_DOWNLOAD_PDF,
  DB_DL_OPEN,
  DB_DL_VOID,
  dbCopyIdItem,
} from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcItemCardComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import type { Observable } from 'rxjs';

import { dbServerPaging } from '../../../shared/server-paging';
import { documentRequestErrorMessage } from '../../authoring/document-authoring.util';
import { documentLanguageLabel } from '../../editor/document-editor.model';
import { DocumentCreateModalComponent } from '../document-create-modal/document-create-modal.component';
import { adminDocumentState, adminDocumentStatusLabel } from '../document-labels';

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
  private readonly service = inject(AdminDocumentsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  /** The row action that is running (names the success toast). */
  private pendingAction: 'void' | 'delete' | null = null;

  readonly status = signal<AdminDocumentStatus | ''>('');
  readonly paging = dbServerPaging(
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

  constructor() {
    // Void / delete run from confirm dialogs that close at once: their outcome is a toast (`error` is for loads only).
    watchMutationFeedback({
      loading$: this.facade.getActing$(),
      error$: this.facade.getMutationError$(),
      notify: this.notify,
      destroyRef: this.destroyRef,
      success: () => this.actionSuccessMessage(),
    });
  }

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
  readonly voidReasonLabel = $localize`:@@featureDocumentsAdmin-voidReason:Reason`;
  readonly statuses = ADMIN_DOCUMENT_STATUSES.map((status) => ({
    id: status,
    label: adminDocumentStatusLabel(status),
  }));

  readonly listLabel = $localize`:@@featureDocumentsAdmin-listTitle:Documents`;
  readonly searchPlaceholder = $localize`:@@featureDocumentsAdmin-search:Search documents`;
  readonly createLabel = $localize`:@@featureDocumentsAdmin-create:Create document`;
  readonly statusFilterLabel = $localize`:@@featureDocumentsAdmin-statusFilter:Status`;
  readonly allStatusesLabel = $localize`:@@featureDocumentsAdmin-allStatuses:All statuses`;
  readonly emptyText = $localize`:@@featureDocumentsList-empty:No documents yet.`;
  readonly voidTitle = $localize`:@@featureDocumentsAdmin-voidTitle:Void document?`;
  readonly voidMessage = $localize`:@@featureDocumentsAdmin-voidMessage:The signing links stop working and every party is told. This cannot be undone.`;
  readonly deleteTitle = $localize`:@@featureDocumentsAdmin-deleteTitle:Delete draft?`;
  readonly deleteMessage = $localize`:@@featureDocumentsAdmin-deleteMessage:The draft and its links are removed.`;
  readonly downloadFailedText = $localize`:@@featureDocumentsAdmin-downloadFailed:The PDF could not be downloaded.`;
  readonly signedPdfLabel = $localize`:@@featureDocumentsAdmin-downloadSigned:Download signed PDF`;
  readonly voidLabel = DB_DL_VOID;
  readonly deleteLabel = DB_DL_DELETE;

  readonly columns: FpcTableColumn<AdminDocumentListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureDocumentsAuthoring-colStatus:Status`,
      type: 'state',
      state: (row) => adminDocumentState(row.status),
    },
    {
      id: 'number',
      label: $localize`:@@featureDocumentsAuthoring-colNumber:Number`,
      value: (row) => row.number,
      mono: true,
      priority: 1,
    },
    {
      id: 'title',
      label: $localize`:@@featureDocumentsAdmin-colTitle:Title`,
      value: (row) => row.title,
      required: true,
      priority: 1,
    },
    {
      id: 'language',
      label: $localize`:@@featureDocumentsAdmin-colLanguage:Language`,
      value: (row) => documentLanguageLabel(row.language),
      priority: 3,
    },
    {
      id: 'signers',
      label: $localize`:@@featureDocumentsAdmin-colSigners:Signed`,
      value: (row) => `${row.partyCounts.signed} / ${row.partyCounts.signers}`,
      align: 'end',
      priority: 2,
    },
    {
      id: 'sentAt',
      label: $localize`:@@featureDocumentsAdmin-colSent:Sent`,
      value: (row) => (row.sentAt ? formatBillingDateTime(row.sentAt) : ''),
      priority: 2,
    },
    {
      id: 'updatedAt',
      label: $localize`:@@featureDocumentsAuthoring-colUpdated:Updated`,
      value: (row) => formatBillingDateTime(row.updatedAt),
      priority: 3,
    },
  ];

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

  readonly canVoid = computed(() => this.voidReason().trim().length > 0 && !this.acting());

  setStatus(status: string): void {
    this.status.set((status as AdminDocumentStatus) || '');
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
        this.download(this.service.downloadContent(row.id), `${row.number}.pdf`);
        break;
      case 'final':
        this.download(this.service.downloadFinal(row.id), `${row.number}-signed.pdf`);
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

    if (action === 'void') return $localize`:@@featureDocumentsAdmin-feedbackVoided:The document was voided.`;

    return action === 'delete' ? $localize`:@@featureDocumentsAdmin-deletedToast:Document deleted.` : null;
  }

  private download(source: Observable<Blob>, fileName: string): void {
    source.subscribe({
      next: (blob) => saveFile(blob, fileName),
      error: (error: unknown) => this.notify.error(documentRequestErrorMessage(error, this.downloadFailedText)),
    });
  }
}
