import { ChangeDetectionStrategy, Component, inject, input, viewChild } from '@angular/core';
import {
  CustomerDnsAccountsService,
  type CustomerDnsAccount,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { fpcCopyText, type FpcMenuItem, type FpcTableColumn } from '@forepath/shared/frontend/ui-components';
import type { Observable } from 'rxjs';

import { customerAccountAvailabilityLabel } from '../../cloud-accounts/cloud-accounts.util';
import {
  dnsAccountColumns,
  dnsAccountRowMenu,
  dnsAccountsErrorMessage,
  notifyDnsAccountActive,
  notifyDnsAccountLocked,
  notifyDnsAccountVerified,
} from '../../cloud-accounts/dns-accounts.util';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';

/**
 * Own DNS accounts of one customer (Administration → Customer profiles → DNS accounts): read only, with verify and
 * lock / unlock (the customer is notified and cannot lift a lock). Credentials belong to the customer and are never shown or changed here.
 */
@Component({
  selector: 'framework-customer-dns-accounts',
  standalone: true,
  imports: [ProfileRelatedListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-dns-accounts.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerDnsAccountsComponent {
  private readonly service = inject(CustomerDnsAccountsService);
  private readonly notify = inject(NotifyService);
  private readonly list = viewChild(ProfileRelatedListComponent);

  readonly userId = input.required<string>();
  readonly ariaLabel = input($localize`:@@featureProfileDetail-tabDnsAccounts:DNS accounts`);
  readonly emptyMessage = $localize`:@@featureProfileDetail-dnsAccountsEmpty:This customer has no DNS accounts.`;

  readonly columns: FpcTableColumn<CustomerDnsAccount>[] = [
    ...dnsAccountColumns(),
    {
      id: 'availability',
      label: $localize`:@@featureCloudAccounts-colAvailability:Availability`,
      value: (row) => customerAccountAvailabilityLabel(row),
    },
  ];
  readonly load = (q: ProfileRelatedQuery): Observable<ProfileRelatedPage<CustomerDnsAccount>> =>
    this.service.listForCustomer(this.userId(), q);
  readonly rowMenu = (row: CustomerDnsAccount): FpcMenuItem[] => dnsAccountRowMenu(row, { manage: false });

  onRowAction(row: CustomerDnsAccount, action: string): void {
    switch (action) {
      case 'verify':
        this.service.adminVerify(row.id).subscribe({
          next: (updated) => {
            notifyDnsAccountVerified(this.notify, updated);
            this.reload();
          },
          error: (error: unknown) => this.notify.error(dnsAccountsErrorMessage(error)),
        });
        break;
      case 'activate':
      case 'lock':
      case 'unlock':
        this.service.adminSetActive(row.id, action !== 'lock').subscribe({
          next: () => {
            if (action === 'activate') notifyDnsAccountActive(this.notify, true);
            else notifyDnsAccountLocked(this.notify, action === 'lock');

            this.reload();
          },
          error: (error: unknown) => this.notify.error(dnsAccountsErrorMessage(error)),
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
