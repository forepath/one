import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FpcBadgeComponent, FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { distinctUntilChanged, map } from 'rxjs';

import { DOMAINS_ADMIN_ROUTE_DATA_KEY } from '../../constants/domain-manager.constants';
import { domainStatusLabel } from '../../labels/domain-manager.labels';
import type { RegisteredDomain } from '../../types/domain-manager.types';
import { domainStatusTone } from '../../utils/domain-tones.utils';
import { domainsPage } from '../../utils/domain-urls.utils';
import { DomainDetailComponent } from '../domain-detail/domain-detail.component';

/** Page of one domain, for its customer or (admin route) for staff. */
@Component({
  selector: 'decabill-domain-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DomainDetailComponent, FpcBadgeComponent, FpcPageHeaderComponent],
  templateUrl: './domain-detail-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DomainDetailPageComponent {
  private readonly route = inject(ActivatedRoute);

  readonly adminMode = this.route.snapshot.data[DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = domainsPage(this.adminMode);
  readonly backLabel = $localize`:@@domain-manager-back:Back to domains`;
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
