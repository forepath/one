import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { CustomerReferences } from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';

/** Read-only customer references ("your reference") of a document. Renders nothing without references. */
@Component({
  selector: 'framework-customer-references-summary',
  standalone: true,
  imports: [FpcItemCardComponent],
  templateUrl: './customer-references-summary.component.html',
  // `bare` rows are children of the host's `<dl>`.
  host: { style: 'display: contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerReferencesSummaryComponent {
  readonly references = input<CustomerReferences | null | undefined>(null);
  /** Plain `<dl>` rows without the card (e.g. inside an existing details panel). */
  readonly bare = input(false);
  /** Card title (default "Your references"). */
  readonly heading = input<string | null>(null);
  readonly defaultHeading = $localize`:@@featureCustomerReferences-title:Your references`;

  readonly rows = computed(() => {
    const references = this.references();
    const rows: Array<{ label: string; value: string }> = [];

    if (!references) return rows;

    if (references.orderReference) {
      rows.push({
        label: this.heading()
          ? $localize`:@@featureCustomerReferences-orderReferenceNeutral:Order reference`
          : $localize`:@@featureCustomerReferences-orderReference:Your reference`,
        value: references.orderReference,
      });
    }

    if (references.orderDate) {
      rows.push({
        label: this.heading()
          ? $localize`:@@featureCustomerReferences-orderDateNeutral:Order date`
          : $localize`:@@featureCustomerReferences-orderDate:Your order of`,
        value: formatBillingDate(references.orderDate),
      });
    }

    if (references.contractReference) {
      rows.push({
        label: $localize`:@@featureCustomerReferences-contractReference:Contract reference`,
        value: references.contractReference,
      });
    }

    if (references.projectReference) {
      rows.push({
        label: $localize`:@@featureCustomerReferences-projectReference:Project reference`,
        value: references.projectReference,
      });
    }

    if (references.buyerReference) {
      rows.push({
        label: $localize`:@@featureCustomerReferences-buyerReference:Buyer reference`,
        value: references.buyerReference,
      });
    }

    return rows;
  });
}
