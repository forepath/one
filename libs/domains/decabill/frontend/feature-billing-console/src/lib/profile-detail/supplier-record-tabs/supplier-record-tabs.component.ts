import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import {
  type SupplierContractResponse,
  SupplierContractsService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { LinkedDocumentsDirective } from '@forepath/decabill/frontend/util-contributor-host';
import type { FpcTableColumn } from '@forepath/shared/frontend/ui-components';
import { map, type Observable, of } from 'rxjs';

import { AdminBillingPageComponent } from '../../admin-billing-page/admin-billing-page.component';
import {
  ProfileRelatedListComponent,
  type ProfileRelatedPage,
  type ProfileRelatedQuery,
} from '../profile-related-list/profile-related-list.component';
import { SupplierArticlesComponent } from '../supplier-articles/supplier-articles.component';

/** Tabs on the page of a supplier that belong to areas without a library of their own. Each moves with its area. */
@Component({
  selector: 'framework-supplier-record-tabs',
  imports: [
    AdminBillingPageComponent,
    LinkedDocumentsDirective,
    ProfileRelatedListComponent,
    SupplierArticlesComponent,
  ],
  templateUrl: './supplier-record-tabs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class SupplierRecordTabsComponent {
  private readonly contracts = inject(SupplierContractsService);

  readonly tab = input.required<string>();
  readonly recordId = input.required<string>();
  /** Account behind the profile. */
  readonly userId = input('');
  readonly name = input('');

  readonly contractsLabel = $localize`:@@featureProfileDetail-tabContracts:Contracts`;
  readonly contractColumns: FpcTableColumn<SupplierContractResponse>[] = [
    {
      id: 'number',
      label: $localize`:@@featureProfileDetail-colContractNumber:Contract number`,
      value: (row) => row.contractNumber,
      mono: true,
      required: true,
    },
    {
      id: 'created',
      label: $localize`:@@featureProfileDetail-colCreated:Created`,
      value: (row) => formatBillingDate(row.createdAt),
    },
  ];

  /** All contracts at once: there are few for each supplier. */
  readonly loadContracts = (query: ProfileRelatedQuery): Observable<ProfileRelatedPage<SupplierContractResponse>> =>
    query.offset > 0
      ? of({ items: [], total: 0 })
      : this.contracts.list(this.recordId(), query.search).pipe(map((items) => ({ items, total: items.length })));
}
