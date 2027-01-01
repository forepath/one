import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';

import { DomainContactsListComponent } from '../domain-contacts-list/domain-contacts-list.component';
import { DOMAINS_ADMIN_ROUTE_DATA_KEY } from '../domain-manager.constants';

/**
 * Contacts of domains: those of the signed-in customer, or (admin route) of all customers. The page is there before the
 * first order, so contacts can be prepared.
 */
@Component({
  selector: 'framework-domain-contacts-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DomainContactsListComponent, FpcPageHeaderComponent],
  templateUrl: './domain-contacts-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DomainContactsPageComponent {
  readonly adminMode = inject(ActivatedRoute).snapshot.data[DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly pageTitle = $localize`:@@featureDomains-contactsTitle:Domain contacts`;
}
