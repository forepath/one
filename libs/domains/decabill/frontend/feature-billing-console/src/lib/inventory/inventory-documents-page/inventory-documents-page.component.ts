import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AdminInventoryService,
  InventoryFacade,
  type InventoryMovement,
  type InventoryMovementType,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDateTime } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcAlertComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcTableCellDirective,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';

import { dbServerPaging } from '../../shared/server-paging';
import { formatInventoryQuantity, INVENTORY_REASON_LABELS, inventoryMovementState } from '../inventory-labels';
import { InventoryNavComponent } from '../inventory-nav/inventory-nav.component';
import { InventoryRouteCellComponent } from '../inventory-route-cell/inventory-route-cell.component';

/**
 * Numbered movement documents (PUT- / TRF- / WDR- / LND- / RTN-). The PDFs are archived and signed in the File Explorer under
 * `inventory/documents`; this list downloads them directly.
 */
@Component({
  selector: 'framework-inventory-documents-page',
  standalone: true,
  imports: [
    FpcAlertComponent,
    FpcDataTableComponent,
    FpcTableCellDirective,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FormsModule,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    InventoryNavComponent,
    InventoryRouteCellComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-documents-page.component.html',
})
export class InventoryDocumentsPageComponent implements OnInit, OnDestroy {
  private readonly facade = inject(InventoryFacade);
  private readonly service = inject(AdminInventoryService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly pageTitle = $localize`:@@featureInventory-title:Inventory`;
  readonly documentsTitle = $localize`:@@featureInventoryNav-documents:Documents`;

  readonly movements = toSignal(this.facade.movements$, { requireSync: true });
  readonly type = signal<InventoryMovementType | 'all'>('all');
  readonly filtersOpen = signal(false);
  typeDraft: InventoryMovementType | 'all' = 'all';
  readonly requestId = signal<string | null>(this.route.snapshot.queryParamMap.get('request'));

  readonly paging = dbServerPaging(
    (query) =>
      this.facade.loadMovements({
        ...query,
        filters: {
          ...(this.type() !== 'all' ? { type: this.type() as InventoryMovementType } : {}),
          ...(this.requestId() ? { requestId: this.requestId()! } : {}),
        },
      }),
    { url: 'doc-', filters: () => [this.type(), this.requestId()] },
  );

  readonly columns: FpcTableColumn<InventoryMovement>[] = [
    {
      id: 'type',
      label: $localize`:@@featureInventory-colType:Type`,
      type: 'state',
      state: (row) => inventoryMovementState(row.type),
    },
    {
      id: 'number',
      label: $localize`:@@featureInventory-colDocument:Document`,
      value: (row) => row.documentNumber,
      required: true,
      mono: true,
    },
    {
      id: 'article',
      label: $localize`:@@featureInventory-colArticle:Article`,
      value: (row) => row.articleName,
      priority: 1,
    },
    {
      id: 'route',
      label: $localize`:@@featureInventoryDocuments-route:From → To`,
      value: (row) =>
        [row.source, row.target]
          .map((side) => (side ? `${side.warehouseCode} / ${side.compartmentCode}` : ''))
          .join(' '),
      priority: 2,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureInventory-colQuantity:Quantity`,
      value: (row) => formatInventoryQuantity(row.quantity, row.unit),
      align: 'end',
    },
    {
      id: 'reason',
      label: $localize`:@@featureInventoryMove-reason:Reason`,
      value: (row) => (row.reason ? INVENTORY_REASON_LABELS[row.reason] : ''),
      priority: 3,
    },
    {
      id: 'by',
      label: $localize`:@@featureInventoryDocuments-by:By`,
      value: (row) => row.performedByEmail ?? '',
      priority: 3,
    },
    {
      id: 'date',
      label: $localize`:@@featureInventory-colDate:Date`,
      value: (row) => formatBillingDateTime(row.createdAt),
      priority: 2,
    },
  ];

  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'pdf', label: $localize`:@@featureInventory-downloadDocument:Download document`, icon: 'file-earmark-pdf' },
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

  applyFilters(): void {
    this.type.set(this.typeDraft);
    this.filtersOpen.set(false);
  }

  clearFilters(): void {
    this.typeDraft = 'all';
    this.type.set('all');
  }

  clearRequestFilter(): void {
    this.requestId.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { request: null },
      queryParamsHandling: 'merge',
    });
  }

  onRowAction(row: InventoryMovement, action: string): void {
    if (action === 'pdf') this.download(row);
    else if (action === 'article') void this.router.navigate(['/administration/inventory/articles', row.articleId]);
    else if (action === 'copy-id') fpcCopyText(row.id);
  }

  download(row: InventoryMovement): void {
    this.service
      .downloadMovementPdf(row.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((blob) => saveFile(blob, `${row.documentNumber}.pdf`));
  }
}
