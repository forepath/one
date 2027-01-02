import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';

import { DOMAIN_SERVICE_KIND, DOMAINS_ADMIN_ROUTE_DATA_KEY } from '../../constants/domain-manager.constants';
import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import { RegisteredDomainsListComponent } from '../registered-domains-list/registered-domains-list.component';

/** Domains of the signed-in customer, or (admin route) of all customers. New ones are ordered in the plan order wizard. */
@Component({
  selector: 'decabill-registered-domains-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FpcPageHeaderComponent, RegisteredDomainsListComponent],
  templateUrl: './registered-domains-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class RegisteredDomainsPageComponent {
  private readonly facade = inject(DomainManagerFacade);
  private readonly router = inject(Router);

  readonly adminMode = inject(ActivatedRoute).snapshot.data[DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly pageTitle = $localize`:@@domain-manager-title:Domains`;

  private readonly plans = toSignal(this.facade.value$('plans'), { initialValue: null });
  readonly canOrder = computed(() => !this.adminMode && (this.plans()?.length ?? 0) > 0);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.closeView('list'));

    if (!this.adminMode) this.facade.load({ kind: 'plans' }, { silent: true });
  }

  /** The plan catalog, filtered to domains. */
  openOrder(): void {
    void this.router.navigate(['/orders/subscriptions'], {
      queryParams: { order: 'true', serviceType: DOMAIN_SERVICE_KIND },
    });
  }
}
