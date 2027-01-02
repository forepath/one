import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  LogOutputComponent,
  type MetricRange,
  MetricRangeSelectorComponent,
} from '@forepath/decabill/frontend/ui-server-resources';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcSpinnerComponent,
  FpcButtonGroupComponent,
  FpcKeyValueDirective,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { containerFacts } from '../../labels/container-facts.labels';
import { containerState, lockedTitle } from '../../labels/container-resources.labels';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import type { ContainerManagerContainer } from '../../types/container-manager.types';
import { findImageRef, isRunning, mountedVolumeNames, networkIdsByName } from '../../utils/container-resources.utils';
import { ComposeLinkComponent } from '../compose-link/compose-link.component';
import { ContainerActionsStore } from '../container-manager-tab/container-actions.store';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';
import { ContainerMonitoringComponent } from '../container-monitoring/container-monitoring.component';
import { ContainerUsageComponent } from '../container-usage/container-usage.component';
import { CopyButtonComponent } from '../copy-button/copy-button.component';
import { ResourceRowListComponent } from '../resource-row-list/resource-row-list.component';

/** A container: what it is, what it uses, how it did over time, and what it writes. */
@Component({
  selector: 'decabill-container-details',
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcSpinnerComponent,
    FpcButtonGroupComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    ComposeLinkComponent,
    ContainerMonitoringComponent,
    ContainerUsageComponent,
    CopyButtonComponent,
    LogOutputComponent,
    MetricRangeSelectorComponent,
    ResourceRowListComponent,
  ],
  templateUrl: './container-details.component.html',
  styleUrl: './container-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerDetailsComponent {
  private readonly facade = inject(ContainerManagerFacade);
  private readonly locale = inject(LOCALE_ID);
  protected readonly tab = inject(ContainerManagerTabStore);
  protected readonly actions = inject(ContainerActionsStore);

  readonly container = input.required<ContainerManagerContainer>();

  protected readonly statsRange = toSignal(this.facade.statsHistoryRange$, { initialValue: '1h' as MetricRange });
  protected readonly logLines = toSignal(this.facade.logLines$, { initialValue: [] as string[] });
  protected readonly logsCollectedAt = toSignal(this.facade.logsCollectedAt$, { initialValue: null });
  protected readonly logsTruncated = toSignal(this.facade.logsTruncated$, { initialValue: false });
  protected readonly loadingLogs = toSignal(this.facade.loadingLogs$, { initialValue: false });

  protected readonly actionsLabel = $localize`:@@container-manager-containerActionsAria:Container actions`;
  protected readonly limitsLabel = $localize`:@@container-manager-limitsTitle:Resource limits`;
  protected readonly startLabel = $localize`:@@container-manager-start:Start container`;
  protected readonly stopLabel = $localize`:@@container-manager-stop:Stop container`;
  protected readonly restartLabel = $localize`:@@container-manager-restart:Restart container`;

  protected readonly state = computed(() => containerState(this.container()));
  protected readonly isRunning = computed(() => isRunning(this.container()));
  /** Why it cannot be changed here; `null`: it can. */
  protected readonly locked = computed(() => lockedTitle(this.container()));
  protected readonly facts = computed(() => containerFacts(this.container(), this.locale));
  protected readonly imageRef = computed(() => findImageRef(this.tab.resources(), this.container().imageId));
  protected readonly networkIds = computed(() => networkIdsByName(this.tab.resources(), this.container().networks));
  protected readonly volumeNames = computed(() => mountedVolumeNames(this.container()));

  protected setStatsRange(range: MetricRange): void {
    this.facade.setStatsHistoryRange(range, this.tab.service()?.adminMode);
  }
}
