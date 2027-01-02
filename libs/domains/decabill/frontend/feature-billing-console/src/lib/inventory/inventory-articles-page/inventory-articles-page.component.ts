import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { InventoryFacade, type InventoryArticle } from '@forepath/decabill/frontend/data-access-billing-console';
import { dbCopyIdItem, dbOpenItem, DB_DL_EDIT } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcButtonComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormSwitchComponent,
  FpcPageHeaderComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';

import { dbServerPaging } from '../../shared/server-paging';
import { InventoryArticleFormComponent } from '../inventory-article-form/inventory-article-form.component';
import { InventoryLabelPrintDialogComponent } from '../inventory-label-print-dialog/inventory-label-print-dialog.component';
import {
  formatInventoryPrice,
  formatInventoryQuantity,
  inventoryActiveState,
  inventoryStockState,
} from '../inventory-labels';
import { InventoryNavComponent } from '../inventory-nav/inventory-nav.component';

/** All articles (server-paged), filterable to low stock; opens the article detail. */
@Component({
  selector: 'framework-inventory-articles-page',
  standalone: true,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormSwitchComponent,
    FpcPageHeaderComponent,
    InventoryArticleFormComponent,
    InventoryLabelPrintDialogComponent,
    InventoryNavComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-articles-page.component.html',
})
export class InventoryArticlesPageComponent implements OnInit, OnDestroy {
  private readonly facade = inject(InventoryFacade);
  private readonly router = inject(Router);

  readonly pageTitle = $localize`:@@featureInventory-title:Inventory`;
  readonly articlesTitle = $localize`:@@featureInventoryNav-articles:Articles`;
  readonly addLabel = $localize`:@@featureInventoryArticles-add:New article`;
  readonly printLabelsLabel = $localize`:@@featureInventoryLabels-title:Print labels`;
  /** Selected article ids (kept across pages for bulk label printing). */
  readonly selected = signal<readonly string[]>([]);
  readonly labelOpen = signal(false);

  readonly articles = toSignal(this.facade.articles$, { requireSync: true });
  readonly lowStockOnly = signal(false);
  readonly formOpen = signal(false);
  readonly editArticle = signal<InventoryArticle | null>(null);

  readonly paging = dbServerPaging(
    (query) => this.facade.loadArticles({ ...query, lowStockOnly: this.lowStockOnly() }),
    { url: '', filters: () => this.lowStockOnly() },
  );

  readonly columns: FpcTableColumn<InventoryArticle>[] = [
    {
      id: 'state',
      label: $localize`:@@featureInventory-colState:State`,
      type: 'state',
      state: (row) =>
        row.isActive ? inventoryStockState(row.totalQuantity, row.reorderPoint) : inventoryActiveState(false),
    },
    {
      id: 'number',
      label: $localize`:@@featureInventory-articleNumber:Article number`,
      value: (row) => row.articleNumber,
      mono: true,
    },
    {
      id: 'name',
      label: $localize`:@@featureInventory-name:Name`,
      value: (row) => row.name,
      required: true,
      priority: 1,
    },
    { id: 'ean', label: 'EAN', value: (row) => row.ean ?? '', mono: true, priority: 3 },
    {
      id: 'stock',
      label: $localize`:@@featureInventory-onHand:On hand`,
      value: (row) => formatInventoryQuantity(row.totalQuantity, row.unit),
      align: 'end',
    },
    {
      id: 'requested',
      label: $localize`:@@featureInventoryArticles-requested:Requested`,
      value: (row) => (row.requestedQuantity > 0 ? formatInventoryQuantity(row.requestedQuantity, row.unit) : ''),
      align: 'end',
      priority: 3,
    },
    {
      id: 'locations',
      label: $localize`:@@featureInventoryArticles-locations:Locations`,
      value: (row) => row.locationCount,
      align: 'end',
      priority: 3,
    },
    {
      id: 'price',
      label: $localize`:@@featureInventoryArticleForm-salesPrice:Sales price`,
      value: (row) => formatInventoryPrice(row.salesPriceNet, row.currency),
      align: 'end',
      priority: 2,
    },
  ];

  readonly articleLink = (row: InventoryArticle): string => `/administration/inventory/articles/${row.id}`;
  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'labels', label: this.printLabelsLabel, icon: 'printer' },
    dbCopyIdItem(),
  ];
  readonly hasArticles = computed(() => this.articles().items.length > 0);

  ngOnInit(): void {
    this.facade.loadSummary();
    this.facade.connectLive();
  }

  ngOnDestroy(): void {
    this.facade.disconnectLive();
  }

  openForm(article: InventoryArticle | null): void {
    this.editArticle.set(article);
    showModal(this.formOpen);
  }

  openLabels(): void {
    if (this.selected().length > 0) showModal(this.labelOpen);
  }

  onRowAction(row: InventoryArticle, action: string): void {
    if (action === 'open') void this.router.navigateByUrl(this.articleLink(row));
    else if (action === 'edit') this.openForm(row);
    else if (action === 'labels') {
      this.selected.set([row.id]);
      this.openLabels();
    } else if (action === 'copy-id') fpcCopyText(row.id);
  }
}
