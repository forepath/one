import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FpcBadgeComponent, FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged, map } from 'rxjs';

import { contributorPageLink } from '../../contributor-ui.registry';
import { DomainDetailComponent } from '../domain-detail/domain-detail.component';
import { DOMAINS_ADMIN_ROUTE_DATA_KEY, DOMAINS_PAGE_ID } from '../domain-manager.constants';
import type { RegisteredDomain } from '../domain-manager.types';
import { domainStatusLabel, domainStatusTone } from '../registered-domains.util';

/** Page of one domain, for its customer or (admin route) for staff. */
@Component({
  selector: 'framework-domain-detail-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DomainDetailComponent, FpcBadgeComponent, FpcPageHeaderComponent],
  templateUrl: './domain-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DomainDetailPageComponent {
  private readonly route = inject(ActivatedRoute);

  readonly adminMode = this.route.snapshot.data[DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = contributorPageLink(this.adminMode ? 'admin' : 'customer', DOMAINS_PAGE_ID);
  readonly backLabel = $localize`:@@featureDomains-back:Back to domains`;
  readonly domainId = toSignal(
    this.route.paramMap.pipe(
      map((params) => params.get('domainId')),
      distinctUntilChanged(),
    ),
    { initialValue: null },
  );
  readonly domain = signal<RegisteredDomain | null>(null);
  readonly statusLabel = domainStatusLabel;
  readonly statusTone = domainStatusTone;
}
