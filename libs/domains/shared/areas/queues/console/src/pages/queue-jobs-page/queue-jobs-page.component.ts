import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { QUEUES_AREA, type QueueJobState } from '@forepath/queues-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcPageHeaderComponent,
  FpcSectionContainerComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { map } from 'rxjs';

import { JobDetailsModalComponent } from '../../components/job-details-modal/job-details-modal.component';
import { JobListComponent } from '../../components/job-list/job-list.component';
import { QueuesFacade } from '../../state/queues/queues.facade';
import type { QueueJobQuery } from '../../types/queue-job-query.types';

@Component({
  selector: 'shared-queue-jobs-page',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcPageHeaderComponent,
    FpcSectionContainerComponent,
    JobDetailsModalComponent,
    JobListComponent,
  ],
  templateUrl: './queue-jobs-page.component.html',
  styleUrl: './queue-jobs-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueueJobsPageComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly facade = inject(QueuesFacade);

  protected readonly backTitle = $localize`:@@queues-back:Back to all queues`;
  protected readonly queue = toSignal(this.route.paramMap.pipe(map((params) => params.get('queue') ?? '')), {
    initialValue: '',
  });
  protected readonly state = signal<QueueJobState | null>(null);
  protected readonly name = signal('');
  protected readonly pageSize = signal(50);
  /** Another queue or filter starts at the first page again. */
  protected readonly page = linkedSignal({
    source: () => [this.queue(), this.state(), this.name(), this.pageSize()],
    computation: () => 1,
  });
  private readonly query = computed<QueueJobQuery>(() => ({
    queue: this.queue(),
    state: this.state(),
    name: this.name().trim(),
    limit: this.pageSize(),
    offset: (this.page() - 1) * this.pageSize(),
  }));

  constructor() {
    effect(() => this.facade.loadJobs(this.query()));
    liveReload(
      computed(() => ({ area: QUEUES_AREA, id: this.queue() })),
      () => this.facade.loadJobs(this.query()),
    );
  }

  protected leave(): void {
    void this.router.navigate(['..'], { relativeTo: this.route });
  }
}
