import { ChangeDetectionStrategy, Component, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AdminDunningService, type DunningCaseListItem } from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  fpcCopyText,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { formatBillingDate, formatBillingMoney } from '../../billing-format';
import {
  AdminInvoiceDunningModalComponent,
  type InvoiceDunningForm,
} from '../../dunning/admin-invoice-dunning-modal/admin-invoice-dunning-modal.component';
import { CollectionCaseModalComponent } from '../../dunning/collection-case-modal/collection-case-modal.component';
import { getUnnumberedInvoiceLabel } from '../../named-label.util';
import { dbCopyIdItem, DB_DL_RESUME } from '../../shared/data-list';
import { dunningState } from '../../shared/table-states';
import { profileActionErrorMessage } from '../profile-account-actions/profile-account-actions.component';
import { appUrl } from '../profile-detail.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

/**
 * Dunning cases of one customer with the actions of Administration → Dunning: notices and details, issue, pause,
 * resume, waive charges, hand over to collection, collection case (same modals as the dunning page).
 */
@Component({
  selector: 'framework-customer-dunning-cases',
  standalone: true,
  imports: [
    FpcAlertComponent,
    AdminInvoiceDunningModalComponent,
    CollectionCaseModalComponent,
    ProfileRelatedListComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-dunning-cases.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerDunningCasesComponent {
  private readonly service = inject(AdminDunningService);
  private readonly router = inject(Router);
  private readonly list = viewChild(ProfileRelatedListComponent);

  readonly userId = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabDunning:Dunning`);

  readonly notice = signal<{ tone: 'success' | 'danger'; message: string } | null>(null);
  readonly dunningOpen = signal(false);
  readonly dunningInvoiceId = signal<string | null>(null);
  readonly dunningLabel = signal('');
  readonly dunningStart = signal<InvoiceDunningForm | null>(null);
  readonly collectionOpen = signal(false);
  readonly collectionCaseId = signal<string | null>(null);

  private readonly issueLabel = $localize`:@@featureAdminDunning-issue:Issue next notice`;
  private readonly pauseLabel = $localize`:@@featureAdminDunning-pause:Pause`;
  private readonly waiveLabel = $localize`:@@featureAdminDunning-waive:Waive charges`;
  private readonly handOverLabel = $localize`:@@featureAdminDunning-handOver:Hand over to collection`;
  private readonly detailsLabel = $localize`:@@featureAdminDunning-details:Notices and details`;
  private readonly openInvoiceLabel = $localize`:@@featureAdminDunning-openInvoice:Open in invoices`;
  private readonly collectionCaseLabel = $localize`:@@featureAdminDunning-collectionCase:Collection case`;

  readonly columns: FpcTableColumn<DunningCaseListItem>[] = [
    { id: 'state', label: '', type: 'state', state: (row) => dunningState(row.status) },
    {
      id: 'invoice',
      label: $localize`:@@featureProfileDetail-colInvoice:Invoice`,
      value: (row) => row.invoiceNumber ?? '-',
      mono: true,
      required: true,
    },
    {
      id: 'level',
      label: $localize`:@@featureProfileDetail-colLevel:Level`,
      value: (row) => `${row.level} / ${row.levelCount}`,
    },
    {
      id: 'next',
      label: $localize`:@@featureProfileDetail-colNextAction:Next action`,
      value: (row) => formatBillingDate(row.nextActionOn),
    },
    {
      id: 'due',
      label: $localize`:@@featureProfileDetail-colPrincipal:Principal due`,
      value: (row) => formatBillingMoney(row.principalDue, row.currency),
      align: 'end',
    },
  ];

  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<DunningCaseListItem>> =>
    this.service.listCases({ ...q, view: 'all', userId: this.userId() });
  readonly rowId = (row: DunningCaseListItem): string => row.caseId;

  /** Same items and conditions as the dunning page's case menu. */
  readonly rowMenu = (row: DunningCaseListItem): FpcMenuItem[] => {
    const open = row.status === 'active' || row.status === 'paused';
    const menu: FpcMenuItem[] = [{ id: 'dunning', label: this.detailsLabel, icon: 'card-list' }];

    if (row.status === 'active' && row.level < row.levelCount) {
      menu.push({ id: 'issue', label: this.issueLabel, icon: 'envelope-exclamation' });
    }

    if (row.status === 'active') menu.push({ id: 'pause', label: this.pauseLabel, icon: 'pause-circle' });

    if (row.status === 'paused') menu.push({ id: 'resume', label: DB_DL_RESUME, icon: 'play-circle' });

    if (open && row.chargesOpen > 0) menu.push({ id: 'waive', label: this.waiveLabel, icon: 'eraser' });

    if (open && row.level > 0) menu.push({ id: 'handover', label: this.handOverLabel, icon: 'briefcase' });

    if (row.collectionCaseId) {
      menu.push({ id: 'collection', label: this.collectionCaseLabel, icon: 'briefcase', dividerBefore: true });
    }

    menu.push(
      { id: 'open-invoice', label: this.openInvoiceLabel, icon: 'receipt', dividerBefore: !row.collectionCaseId },
      dbCopyIdItem(),
    );

    return menu;
  };

  onRowAction(row: DunningCaseListItem, action: string): void {
    switch (action) {
      case 'dunning':
        this.openDunning(row, null);
        break;
      case 'issue':
      case 'pause':
      case 'waive':
      case 'handover':
        this.openDunning(row, action);
        break;
      case 'resume':
        this.resume(row);
        break;
      case 'collection':
        if (row.collectionCaseId) {
          this.collectionCaseId.set(row.collectionCaseId);
          this.collectionOpen.set(true);
        }

        break;
      case 'open-invoice':
        if (row.invoiceNumber)
          void this.router.navigateByUrl(appUrl('/administration/billing', { 'inv-q': row.invoiceNumber }));

        break;
      case 'copy-id':
        fpcCopyText(row.caseId);
        break;
    }
  }

  reload(): void {
    this.list()?.reload();
  }

  private openDunning(row: DunningCaseListItem, form: InvoiceDunningForm | null): void {
    this.dunningInvoiceId.set(row.invoiceId);
    this.dunningLabel.set(row.invoiceNumber ?? getUnnumberedInvoiceLabel());
    this.dunningStart.set(form);
    this.dunningOpen.set(true);
  }

  private resume(row: DunningCaseListItem): void {
    this.service.resume(row.invoiceId).subscribe({
      next: () => {
        this.notice.set({ tone: 'success', message: $localize`:@@featureAdminDunning-resumed:Dunning resumed.` });
        this.reload();
      },
      error: (error: unknown) =>
        this.notice.set({
          tone: 'danger',
          message: profileActionErrorMessage(
            error,
            $localize`:@@featureProfileAccount-failed:The action could not be completed.`,
          ),
        }),
    });
  }
}
