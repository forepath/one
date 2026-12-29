import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';

import { DnsDomainsListComponent } from '../dns-domains-list/dns-domains-list.component';

/**
 * Domains of the signed-in customer across all services: own domains (added, delegated, filled with records and
 * assigned to services in any order) and the subdomains their services hold.
 */
@Component({
  selector: 'framework-dns-domains-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DnsDomainsListComponent, FpcPageHeaderComponent],
  templateUrl: './dns-domains-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DnsDomainsPageComponent {
  readonly pageTitle = $localize`:@@featureDnsManager-domainsTitle:Domains`;
}
