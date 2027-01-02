import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { type DocumentLinkType, DOCUMENTS_AREA, type LinkedDocumentListItem } from '@decabill/documents-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_OPEN } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import {
  restoreUnderlyingModal,
  swapToOverlayModal,
  type ModalSwapState,
} from '@forepath/shared/frontend/util-modal-flow';

import { documentStatusLabel, documentStatusTone } from '../../labels/document-signing.labels';
import { LinkedDocumentsFacade } from '../../state/linked-documents/linked-documents.facade';
import { documentSigningErrorMessage } from '../../utils/request-errors.utils';
import { DocumentCreateModalComponent } from '../document-create-modal/document-create-modal.component';

/**
 * Documents linked to one object (offer, subscription, article order, project, customer / supplier / employee profile)
 * as a nested table for its "Documents" section: number, title, status and last change. The plus opens the "New
 * document" dialog in place, linked to the object (inside another dialog pass `hostModalOpen`: that dialog steps aside
 * and comes back when the create dialog is cancelled); a row opens the document.
 */
@Component({
  selector: 'framework-linked-documents',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcButtonComponent, FpcDataTableComponent, FpcEmptyStateComponent, DocumentCreateModalComponent],
  templateUrl: './linked-documents.component.html',
  host: {
    '[class.d-flex]': '!nested()',
    '[class.flex-column]': '!nested()',
    '[class.flex-grow-1]': '!nested()',
    '[class.min-h-0]': '!nested()',
  },
})
export class LinkedDocumentsComponent {
  private readonly documents = inject(LinkedDocumentsFacade);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly linkType = input.required<DocumentLinkType>();
  readonly targetId = input.required<string>();
  /** Hides the create action (read-only views). */
  readonly readOnly = input(false);
  /** Open state of the dialog this section sits in (swapped out while the create dialog is open). */
  readonly hostModalOpen = input<WritableSignal<boolean> | null>(null);
  /** Nested table of a section (default); `false` fills a page tab as a full-height table (host: flex column). */
  readonly nested = input(true);
  readonly createOpen = signal(false);
  private readonly createSwap: ModalSwapState = { suspended: false };
  readonly items = signal<LinkedDocumentListItem[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly paging = fpcServerPaging((query) => this.load(query), {
    filters: () => [this.linkType(), this.targetId()],
  });
  readonly tableLabel = $localize`:@@documents-own-linkedTable:Documents`;
  readonly searchPlaceholder = $localize`:@@documents-own-linkedSearch:Search documents`;
  readonly createLabel = $localize`:@@documents-own-linkedCreate:Create document`;
  readonly columns: FpcTableColumn<LinkedDocumentListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@documents-own-colStatus:Status`,
      type: 'state',
      iconOnly: false,
      state: (item) => ({ label: documentStatusLabel(item.status), tone: documentStatusTone(item.status) }),
    },
    {
      id: 'number',
      label: $localize`:@@documents-own-colNumber:Number`,
      value: (item) => item.number,
      mono: true,
      priority: 1,
    },
    {
      id: 'title',
      label: $localize`:@@documents-own-colTitle:Title`,
      value: (item) => item.title,
      required: true,
      priority: 1,
    },
    {
      id: 'signed',
      label: $localize`:@@documents-own-colSigned:Signed`,
      value: (item) => (item.partyCounts.signers > 0 ? `${item.partyCounts.signed} / ${item.partyCounts.signers}` : ''),
      align: 'end',
      priority: 3,
    },
    {
      id: 'updatedAt',
      label: $localize`:@@documents-own-colUpdated:Updated`,
      value: (item) => formatBillingDate(item.updatedAt),
      priority: 2,
    },
  ];

  constructor() {
    liveReload(DOCUMENTS_AREA, () =>
      this.load({ search: this.paging.search(), page: this.paging.page(), pageSize: this.paging.pageSize() }, true),
    );
  }

  readonly rowMenu = (): readonly FpcMenuItem[] => [{ id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' }];

  create(): void {
    swapToOverlayModal({
      underlyingOpen: this.hostModalOpen() ?? undefined,
      overlayOpen: this.createOpen,
      swapState: this.createSwap,
    });
  }

  /** Created: the detail page opens, the host dialog stays closed. */
  onCreated(): void {
    this.createSwap.suspended = false;
  }

  onCreateClosed(): void {
    const host = this.hostModalOpen();

    if (host) restoreUnderlyingModal({ underlyingOpen: host, swapState: this.createSwap });
  }

  open(item: LinkedDocumentListItem): void {
    void this.router.navigate(['/administration/documents', item.id]);
  }

  private load(query: { search?: string; page: number; pageSize: number }, quiet = false): void {
    const targetId = this.targetId();

    if (!targetId) return;

    if (!quiet) this.loading.set(true);

    this.documents
      .list(this.linkType(), targetId, {
        search: query.search,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.items.set(page.items);
          this.total.set(page.total);
          this.loading.set(false);
          this.error.set(null);
        },
        error: (error: unknown) => {
          this.error.set(documentSigningErrorMessage(error));
          this.loading.set(false);
        },
      });
  }
}
