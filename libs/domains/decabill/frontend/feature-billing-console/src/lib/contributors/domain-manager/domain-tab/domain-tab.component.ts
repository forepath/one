import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { DomainDetailComponent } from '../domain-detail/domain-detail.component';

/** "Domain" tab of the service a domain belongs to. */
@Component({
  selector: 'framework-domain-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DomainDetailComponent],
  templateUrl: './domain-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class DomainTabComponent {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;
}
