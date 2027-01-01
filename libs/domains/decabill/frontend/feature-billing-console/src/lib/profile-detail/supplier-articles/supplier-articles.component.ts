import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  AdminInventoryService,
  InventoryFacade,
  type InventoryArticle,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem, dbOpenItem, DB_DL_DELETE, DB_DL_EDIT } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import type { Observable } from 'rxjs';

import { InventoryArticleFormComponent } from '../../inventory/inventory-article-form/inventory-article-form.component';
import { activeState } from '../../shared/table-states';
import { onMutationSuccess } from '../profile-detail.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

/**
 * Articles of one supplier with the actions of Inventory → Articles: new article (supplier fixed), edit, delete
 * (as on the article page: articles with stock, movements or requests cannot be deleted).
 */
@Component({
  selector: 'framework-supplier-articles',
  standalone: true,
  imports: [FpcButtonComponent, FpcConfirmDialogComponent, InventoryArticleFormComponent, ProfileRelatedListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplier-articles.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class SupplierArticlesComponent {
  private readonly inventoryService = inject(AdminInventoryService);
  private readonly facade = inject(InventoryFacade);
  private readonly router = inject(Router);
  private readonly list = viewChild(ProfileRelatedListComponent);

  readonly supplierId = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabArticles:Articles`);

  readonly addLabel = $localize`:@@featureInventoryArticles-add:New article`;
  readonly deleteLabel = DB_DL_DELETE;
  readonly deleteMessage = $localize`:@@featureInventoryArticleDetail-deleteArticle:The article will be deleted. Articles with stock, movements or requests cannot be deleted; deactivate them instead.`;
  readonly formOpen = signal(false);
  readonly editArticle = signal<InventoryArticle | null>(null);
  readonly confirmOpen = signal(false);
  readonly deleteTarget = signal<InventoryArticle | null>(null);
  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null });

  readonly columns: FpcTableColumn<InventoryArticle>[] = [
    { id: 'state', label: '', type: 'state', state: (row) => activeState(row.isActive) },
    {
      id: 'number',
      label: $localize`:@@featureProfileDetail-colNumber:Number`,
      value: (row) => row.articleNumber,
      mono: true,
    },
    { id: 'name', label: $localize`:@@featureProfileDetail-colName:Name`, value: (row) => row.name, required: true },
    {
      id: 'supplierNumber',
      label: $localize`:@@featureProfileDetail-colSupplierArticle:Supplier article`,
      value: (row) => row.supplierArticleNumber ?? '-',
    },
    {
      id: 'purchase',
      label: $localize`:@@featureProfileDetail-colPurchasePrice:Purchase price`,
      value: (row) => formatBillingMoney(row.purchasePriceNet, row.currency),
      align: 'end',
    },
  ];

  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<InventoryArticle>> =>
    this.inventoryService.listArticles({ ...q, supplierId: this.supplierId() });
  readonly link = (row: InventoryArticle): string => `/administration/inventory/articles/${row.id}`;
  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  private deleting = false;

  constructor() {
    onMutationSuccess(this.facade.mutating$, this.facade.mutationError$, inject(DestroyRef), () => {
      if (this.deleting) {
        this.deleting = false;
        this.confirmOpen.set(false);
        this.deleteTarget.set(null);
        this.list()?.reload();
      }
    });
  }

  openCreate(): void {
    this.editArticle.set(null);
    this.formOpen.set(true);
  }

  reload(): void {
    this.list()?.reload();
  }

  onRowAction(row: InventoryArticle, action: string): void {
    switch (action) {
      case 'open':
        void this.router.navigateByUrl(this.link(row));
        break;
      case 'edit':
        this.editArticle.set(row);
        this.formOpen.set(true);
        break;
      case 'delete':
        this.facade.clearError();
        this.deleteTarget.set(row);
        showModal(this.confirmOpen);
        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
    }
  }

  runDelete(): void {
    const target = this.deleteTarget();

    if (!target) return;

    this.deleting = true;
    this.facade.mutate({ kind: 'deleteArticle', id: target.id });
  }
}
