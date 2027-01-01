import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID, output } from '@angular/core';
import type { QueueJobDetails } from '@forepath/queues-api';
import {
  FpcButtonComponent,
  FpcKeyValueListComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { toJobFacts } from '../../utils/job-facts.utils';

@Component({
  selector: 'shared-job-details-modal',
  imports: [FpcButtonComponent, FpcKeyValueListComponent, FpcModalComponent, FpcModalFooterDirective],
  templateUrl: './job-details-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobDetailsModalComponent {
  private readonly locale = inject(LOCALE_ID);

  /** Closed without a job. */
  readonly job = input.required<QueueJobDetails | null>();
  readonly isStarting = input(false);
  readonly closed = output<void>();
  readonly retried = output<QueueJobDetails>();

  protected readonly facts = computed(() => toJobFacts(this.job(), this.locale));
}
