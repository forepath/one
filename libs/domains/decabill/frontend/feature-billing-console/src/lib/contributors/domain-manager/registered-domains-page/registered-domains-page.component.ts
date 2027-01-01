import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FpcPageHeaderComponent } from '@forepath/shared/frontend/ui-components';
import { catchError, of } from 'rxjs';

import { DOMAINS_ADMIN_ROUTE_DATA_KEY } from '../domain-manager.constants';
import { RegisteredDomainsListComponent } from '../registered-domains-list/registered-domains-list.component';
import { RegisteredDomainsService } from '../registered-domains.service';

/** Domains of the signed-in customer, or (admin route) of all customers. New ones are ordered in the plan order wizard. */
@Component({
  selector: 'framework-registered-domains-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FpcPageHeaderComponent, RegisteredDomainsListComponent],
  templateUrl: './registered-domains-page.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class RegisteredDomainsPageComponent {
  private readonly service = inject(RegisteredDomainsService);
  private readonly router = inject(Router);

  readonly adminMode = inject(ActivatedRoute).snapshot.data[DOMAINS_ADMIN_ROUTE_DATA_KEY] === true;
  readonly pageTitle = $localize`:@@featureDomains-title:Domains`;

  private readonly plans = toSignal(this.adminMode ? of([]) : this.service.plans().pipe(catchError(() => of([]))), {
    initialValue: [],
  });
  readonly canOrder = computed(() => this.plans().length > 0);

  /** The plan catalog, filtered to domains. */
  openOrder(): void {
    void this.router.navigate(['/orders/subscriptions'], { queryParams: { order: 'true', serviceType: 'domain' } });
  }
}
