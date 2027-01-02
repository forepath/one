import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FpcAlertComponent, FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { DOMAIN_RETRY_LABEL } from '../../labels/domain-manager.labels';
import type { RegisteredDomain } from '../../types/domain-manager.types';
import { canUseDomainZone, domainProblemText } from '../../utils/domain-details.utils';

/** What needs attention: refused orders, the owner's email, the nameservers. */
@Component({
  selector: 'decabill-domain-alerts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcButtonComponent],
  templateUrl: './domain-alerts.component.html',
  host: { class: 'd-block flex-shrink-0' },
})
export class DomainAlertsComponent {
  readonly domain = input.required<RegisteredDomain>();
  readonly busy = input(false);

  readonly retryRequested = output<void>();
  readonly verificationRequested = output<void>();
  readonly zoneRequested = output<void>();

  readonly retryLabel = DOMAIN_RETRY_LABEL;
  readonly problem = computed(() => domainProblemText(this.domain()));
  readonly canUseZone = computed(() => canUseDomainZone(this.domain()));
}
