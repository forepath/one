import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { QUEUES_AREA, type QueueSummary } from '@forepath/queues-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcPageHeaderComponent,
  FpcSectionContainerComponent,
  FpcSpinnerComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { QueueListComponent } from '../../components/queue-list/queue-list.component';
import { ScheduleListComponent } from '../../components/schedule-list/schedule-list.component';
import { ServiceListComponent } from '../../components/service-list/service-list.component';
import { QueuesFacade } from '../../state/queues/queues.facade';
import { toServiceRows } from '../../utils/service-rows.utils';

@Component({
  selector: 'shared-queues-page',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcPageHeaderComponent,
    FpcSectionContainerComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    QueueListComponent,
    ScheduleListComponent,
    ServiceListComponent,
  ],
  templateUrl: './queues-page.component.html',
  styleUrl: './queues-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueuesPageComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly facade = inject(QueuesFacade);

  protected readonly title = $localize`:@@queues-title:Queues`;
  protected readonly reloadTitle = $localize`:@@queues-reload:Reload`;
  protected readonly tab = signal<string | null>('queues');
  protected readonly services = computed(() => toServiceRows(this.facade.overview() ?? { services: [], groups: [] }));
  protected readonly queueNames = computed(() => this.facade.problems().queuesWithoutWorker.join(', '));

  constructor() {
    this.reload();
    liveReload(QUEUES_AREA, () => this.reload());
  }

  protected readonly jobsLink = ({ name }: QueueSummary): string =>
    this.router.serializeUrl(this.router.createUrlTree([name], { relativeTo: this.route }));

  protected reload(): void {
    this.facade.loadOverview();
    this.facade.loadSchedules();
  }
}
