import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AdminInventoryService,
  InventoryFacade,
  type InventoryArticle,
  type InventoryLending,
  type InventoryLendingFilters,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import { compressSerialNumbers } from '@forepath/shared/shared/util-barcode';
import { forkJoin } from 'rxjs';

import { dbServerPaging } from '../../shared/server-paging';
import { InventoryArticleSelectComponent } from '../inventory-article-select/inventory-article-select.component';
import { formatInventoryQuantity, INVENTORY_BORROWER_KIND_LABELS, inventoryLendingState } from '../inventory-labels';
import { InventoryLendingReturnDialogComponent } from '../inventory-lending-return-dialog/inventory-lending-return-dialog.component';
import {
  InventoryMoveDialogComponent,
  type InventoryMoveArticle,
} from '../inventory-move-dialog/inventory-move-dialog.component';
import { InventoryNavComponent } from '../inventory-nav/inventory-nav.component';

type LendingStatusFilter = 'open' | 'overdue' | 'returned' | 'all';

/**
 * Stock on loan to customers and staff: open lendings first (by due date, overdue flagged), returned ones on demand.
 * A lending is returned (fully or in parts) from here; each return books a document.
 */
@Component({
  selector: 'framework-inventory-lendings-page',
  standalone: true,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    InventoryArticleSelectComponent,
    InventoryLendingReturnDialogComponent,
    InventoryMoveDialogComponent,
    InventoryNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-lendings-page.component.html',
})
export class InventoryLendingsPageComponent implements OnInit, OnDestroy {
  private readonly facade = inject(InventoryFacade);
  private readonly service = inject(AdminInventoryService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureInventory-title:Inventory`;
  readonly lendingsTitle = $localize`:@@featureInventoryNav-lendings:Lendings`;
  readonly borrowerKindLabels = INVENTORY_BORROWER_KIND_LABELS;

  readonly lendings = toSignal(this.facade.lendings$, { requireSync: true });
  readonly status = signal<LendingStatusFilter>('open');
  readonly filtersOpen = signal(false);
  statusDraft: LendingStatusFilter = 'open';
  readonly returnOpen = signal(false);
  readonly returnLending = signal<InventoryLending | null>(null);
  readonly newLendingLabel = $localize`:@@featureInventoryLendings-new:New lending`;
  readonly pickArticleOpen = signal(false);
  pickedArticleId: string | null = null;
  readonly pickedArticle = signal<InventoryArticle | null>(null);
  readonly lendOpen = signal(false);
  readonly lendArticle = signal<InventoryMoveArticle | null>(null);

  readonly paging = dbServerPaging(
    (query) => this.facade.loadLendings({ ...query, filters: this.filtersFor(this.status()) }),
    { url: 'lnd-', filters: () => [this.status()] },
  );

  readonly columns: FpcTableColumn<InventoryLending>[] = [
    {
      id: 'state',
      label: $localize`:@@featureInventory-colState:State`,
      type: 'state',
      state: (row) => inventoryLendingState(row),
    },
    {
      id: 'number',
      label: $localize`:@@featureInventory-colDocument:Document`,
      value: (row) => row.documentNumber ?? '',
      required: true,
      mono: true,
    },
    {
      id: 'article',
      label: $localize`:@@featureInventory-colArticle:Article`,
      value: (row) => row.article.name,
      priority: 1,
    },
    {
      id: 'borrower',
      label: $localize`:@@featureInventoryLend-borrower:Borrower`,
      value: (row) => row.borrower.name,
      priority: 1,
    },
    {
      id: 'serials',
      label: $localize`:@@featureInventoryMove-serials:Serial numbers`,
      value: (row) => this.serialsOf(row),
      priority: 2,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureInventoryLendings-outstanding:On loan`,
      value: (row) => formatInventoryQuantity(row.outstandingQuantity, row.article.unit),
      align: 'end',
    },
    {
      id: 'due',
      label: $localize`:@@featureInventoryLend-dueDate:Due back`,
      value: (row) => (row.dueDate ? formatBillingDate(row.dueDate) : ''),
      priority: 2,
    },
    {
      id: 'lent',
      label: $localize`:@@featureInventoryLendings-lentAt:Lent`,
      value: (row) => formatBillingDateTime(row.createdAt),
      priority: 3,
    },
  ];

  readonly rowMenu = (row: InventoryLending): FpcMenuItem[] => [
    {
      id: 'return',
      label: $localize`:@@featureInventoryReturn-title:Return lending`,
      icon: 'person-down',
      disabled: row.status !== 'open',
    },
    { id: 'pdf', label: $localize`:@@featureInventoryLendings-documents:Download documents`, icon: 'file-earmark-pdf' },
    { id: 'article', label: $localize`:@@featureInventory-openArticle:Open article`, icon: 'box-seam' },
    dbCopyIdItem(),
  ];

  ngOnInit(): void {
    this.facade.loadSummary();
    this.facade.connectLive();
  }

  ngOnDestroy(): void {
    this.facade.disconnectLive();
  }

  private filtersFor(status: LendingStatusFilter): InventoryLendingFilters {
    switch (status) {
      case 'open':
        return { status: 'open' };
      case 'overdue':
        return { overdue: true };
      case 'returned':
        return { status: 'returned' };
      default:
        return {};
    }
  }

  borrowerKindLabel(row: InventoryLending): string {
    return this.borrowerKindLabels[row.borrower.kind];
  }

  serialsOf(row: InventoryLending): string {
    const tokens = compressSerialNumbers(row.outstandingSerialNumbers);

    return tokens.length > 3 ? `${tokens.slice(0, 3).join(', ')}, …` : tokens.join(', ');
  }

  applyFilters(): void {
    this.status.set(this.statusDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.statusDraft = 'open';
    this.status.set('open');
  }

  openNewLending(): void {
    this.pickedArticleId = null;
    this.pickedArticle.set(null);
    showModal(this.pickArticleOpen);
  }

  continueNewLending(): void {
    const article = this.pickedArticle();

    if (!article) return;

    this.pickArticleOpen.set(false);
    this.facade.clearError();
    this.lendArticle.set({
      id: article.id,
      articleNumber: article.articleNumber,
      name: article.name,
      unit: article.unit,
      serialTracking: article.serialTracking,
    });
    showModal(this.lendOpen);
  }

  openReturn(row: InventoryLending): void {
    if (row.status !== 'open') return;

    this.facade.clearError();
    this.returnLending.set(row);
    showModal(this.returnOpen);
  }

  onRowAction(row: InventoryLending, action: string): void {
    switch (action) {
      case 'return':
        this.openReturn(row);
        break;
      case 'pdf':
        this.downloadDocuments(row);
        break;
      case 'article':
        void this.router.navigate(['/administration/inventory/articles', row.article.id]);
        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
    }
  }

  /** The lending document and its return documents. */
  private downloadDocuments(row: InventoryLending): void {
    this.service
      .listMovements({ lendingId: row.id, limit: 100 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((movements) => {
        if (movements.items.length === 0) return;

        forkJoin(movements.items.map((movement) => this.service.downloadMovementPdf(movement.id)))
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((blobs) =>
            blobs.forEach((blob, index) => saveFile(blob, `${movements.items[index]!.documentNumber}.pdf`)),
          );
      });
  }
}
