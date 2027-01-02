import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LinkedDocumentsDirective } from '@forepath/decabill/frontend/util-contributor-host';

import { AdminArticleOrdersPageComponent } from '../../admin-article-orders-page/admin-article-orders-page.component';
import { AdminBillingPageComponent } from '../../admin-billing-page/admin-billing-page.component';
import { AdminOffersPageComponent } from '../../admin-offers-page/admin-offers-page.component';
import { AdminProjectsPageComponent } from '../../admin-projects-page/admin-projects-page.component';
import { AdminShipmentsPageComponent } from '../../admin-shipments-page/admin-shipments-page.component';
import { AdminSubscriptionsPageComponent } from '../../admin-subscriptions-page/admin-subscriptions-page.component';
import { CustomerCloudAccountsComponent } from '../customer-cloud-accounts/customer-cloud-accounts.component';
import { CustomerDnsAccountsComponent } from '../customer-dns-accounts/customer-dns-accounts.component';
import { CustomerDunningCasesComponent } from '../customer-dunning-cases/customer-dunning-cases.component';

/** Tabs on the page of a customer that belong to areas without a library of their own. Each moves with its area. */
@Component({
  selector: 'framework-customer-record-tabs',
  imports: [
    AdminArticleOrdersPageComponent,
    AdminBillingPageComponent,
    AdminOffersPageComponent,
    AdminProjectsPageComponent,
    AdminShipmentsPageComponent,
    AdminSubscriptionsPageComponent,
    LinkedDocumentsDirective,
    CustomerCloudAccountsComponent,
    CustomerDnsAccountsComponent,
    CustomerDunningCasesComponent,
  ],
  templateUrl: './customer-record-tabs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class CustomerRecordTabsComponent {
  readonly tab = input.required<string>();
  readonly recordId = input.required<string>();
  /** Account behind the profile. */
  readonly userId = input('');
  readonly name = input('');
}
