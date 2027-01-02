import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { DomainDetailComponent } from '../domain-detail/domain-detail.component';

/** "Domain" tab of the service a domain belongs to. */
@Component({
  selector: 'decabill-domain-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DomainDetailComponent],
  templateUrl: './domain-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DomainTabComponent {
  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);
}
