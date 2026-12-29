import { ChangeDetectionStrategy, Component, inject, input, viewChild } from '@angular/core';
import {
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { fpcCopyText, type FpcMenuItem, type FpcTableColumn } from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import {
  cloudAccountColumns,
  cloudAccountRowMenu,
  notifyCloudAccountVerified,
} from '../../cloud-accounts/cloud-accounts-page/cloud-accounts-page.component';
import { cloudAccountsErrorMessage, customerAccountAvailabilityLabel } from '../../cloud-accounts/cloud-accounts.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

const CLOUD_ACCOUNT_CHANGE_TOASTS = {
  activate: $localize`:@@featureCloudAccounts-activated:Cloud account activated.`,
  lock: $localize`:@@featureCloudAccounts-lockedToast:Cloud account locked.`,
  unlock: $localize`:@@featureCloudAccounts-unlockedToast:Cloud account unlocked.`,
} as const;

/**
 * Cloud accounts of one customer (Administration → Customer profiles → Cloud accounts): read only, with verify and
 * lock / unlock (the customer is notified and cannot lift a lock). Credentials belong to the customer and are never shown or changed here.
 */
@Component({
  selector: 'framework-customer-cloud-accounts',
  standalone: true,
  imports: [ProfileRelatedListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-cloud-accounts.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerCloudAccountsComponent {
  private readonly service = inject(CustomerCloudAccountsService);
  private readonly notify = inject(NotifyService);
  private readonly list = viewChild(ProfileRelatedListComponent);

  readonly userId = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabCloudAccounts:Cloud accounts`);
  readonly emptyMessage = $localize`:@@featureProfileDetail-cloudAccountsEmpty:This customer has no cloud accounts.`;

  readonly columns: FpcTableColumn<CustomerCloudAccount>[] = [
    ...cloudAccountColumns(),
    {
      id: 'availability',
      label: $localize`:@@featureCloudAccounts-colAvailability:Availability`,
      value: (row) => customerAccountAvailabilityLabel(row),
    },
  ];
  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<CustomerCloudAccount>> =>
    this.service.listForCustomer(this.userId(), q);
  readonly rowMenu = (row: CustomerCloudAccount): FpcMenuItem[] => cloudAccountRowMenu(row, { manage: false });

  onRowAction(row: CustomerCloudAccount, action: string): void {
    switch (action) {
      case 'verify':
        this.service.adminVerify(row.id).subscribe({
          next: (updated) => {
            notifyCloudAccountVerified(this.notify, updated);
            this.reload();
          },
          error: (error: unknown) => this.notify.error(cloudAccountsErrorMessage(error)),
        });
        break;
      case 'activate':
      case 'lock':
      case 'unlock':
        this.service.adminSetActive(row.id, action !== 'lock').subscribe({
          next: () => {
            this.notify.success(CLOUD_ACCOUNT_CHANGE_TOASTS[action]);
            this.reload();
          },
          error: (error: unknown) => this.notify.error(cloudAccountsErrorMessage(error)),
        });
        break;
      case 'copy-id':
        fpcCopyText(row.id);
        break;
    }
  }

  reload(): void {
    this.list()?.reload();
  }
}
