import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  AdminInventoryService,
  InventoryFacade,
  type InventoryArticle,
  type InventoryLending,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcButtonComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';
import { forkJoin, type Observable } from 'rxjs';

import { InventoryArticleSelectComponent } from '../../inventory/inventory-article-select/inventory-article-select.component';
import { InventoryLendingReturnDialogComponent } from '../../inventory/inventory-lending-return-dialog/inventory-lending-return-dialog.component';
import {
  InventoryMoveDialogComponent,
  type InventoryMoveArticle,
} from '../../inventory/inventory-move-dialog/inventory-move-dialog.component';
import { onMutationSuccess } from '../profile-detail.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

/**
 * Lendings of one employee (as borrower) with the actions of Inventory → Lendings: new lending (the employee is the
 * borrower), return, documents, open article.
 */
@Component({
  selector: 'framework-employee-lendings',
  standalone: true,
  imports: [
    FpcButtonComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    InventoryArticleSelectComponent,
    InventoryLendingReturnDialogComponent,
    InventoryMoveDialogComponent,
    ProfileRelatedListComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './employee-lendings.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class EmployeeLendingsComponent {
  private readonly service = inject(AdminInventoryService);
  private readonly facade = inject(InventoryFacade);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly list = viewChild(ProfileRelatedListComponent);

  readonly borrowerUserId = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabLendings:Lendings`);

  readonly newLendingLabel = $localize`:@@featureInventoryLendings-new:New lending`;
  readonly pickArticleOpen = signal(false);
  readonly lendOpen = signal(false);
  readonly returnOpen = signal(false);
  readonly returnLending = signal<InventoryLending | null>(null);
  readonly pickedArticle = signal<InventoryArticle | null>(null);
  readonly lendArticle = signal<InventoryMoveArticle | null>(null);
  pickedArticleId: string | null = null;

  readonly columns: FpcTableColumn<InventoryLending>[] = [
    {
      id: 'document',
      label: $localize`:@@featureProfileDetail-colNumber:Number`,
      value: (row) => row.documentNumber ?? '-',
      mono: true,
    },
    {
      id: 'article',
      label: $localize`:@@featureProfileDetail-colArticle:Article`,
      value: (row) => row.article?.name ?? '-',
      required: true,
    },
    {
      id: 'quantity',
      label: $localize`:@@featureProfileDetail-colOutstanding:Outstanding`,
      value: (row) => row.outstandingQuantity,
      align: 'end',
    },
    { id: 'due', label: $localize`:@@featureProfileDetail-colDue:Due`, value: (row) => formatBillingDate(row.dueDate) },
  ];

  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<InventoryLending>> =>
    this.service.listLendings({ ...q, borrowerUserId: this.borrowerUserId() });
  /** Same items as Inventory → Lendings. */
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

  constructor() {
    // New lendings and returns: the list reloads after every successful inventory mutation of the dialogs.
    onMutationSuccess(this.facade.mutating$, this.facade.mutationError$, this.destroyRef, () => this.list()?.reload());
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

  onRowAction(row: InventoryLending, action: string): void {
    switch (action) {
      case 'return':
        if (row.status !== 'open') return;

        this.facade.clearError();
        this.returnLending.set(row);
        showModal(this.returnOpen);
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

  /** The lending document and its return documents (as on Inventory → Lendings). */
  private downloadDocuments(row: InventoryLending): void {
    this.service
      .listMovements({ lendingId: row.id, limit: 100 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((movements) => {
        if (movements.items.length === 0) return;

        forkJoin(movements.items.map((movement) => this.service.downloadMovementPdf(movement.id)))
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((blobs) =>
            blobs.forEach((blob, index) => saveFile(blob, `${movements.items[index]?.documentNumber}.pdf`)),
          );
      });
  }
}
