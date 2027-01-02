import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FpcEmptyChartComponent } from '@forepath/shared/frontend/ui-charts';
import { FpcPanelComponent, FpcPanelGridComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';
import { NgApexchartsModule } from 'ng-apexcharts';

import { STATS_CHART_HEIGHT } from '../../constants/container-manager.constants';
import { ContainerManagerFacade } from '../../state/container-manager/container-manager.facade';
import type { ContainerManagerStatsHistoryPoint } from '../../types/container-manager.types';
import { buildCpuChart, buildMemoryChart } from '../../utils/container-stats-charts.utils';

/** Processor and memory of the open container over time. */
@Component({
  selector: 'decabill-container-monitoring',
  imports: [
    FpcEmptyChartComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    NgApexchartsModule,
    NgTemplateOutlet,
  ],
  templateUrl: './container-monitoring.component.html',
  styleUrl: './container-monitoring.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerMonitoringComponent {
  private readonly facade = inject(ContainerManagerFacade);
  private readonly points = toSignal(this.facade.statsHistoryPoints$, {
    initialValue: [] as ContainerManagerStatsHistoryPoint[],
  });

  protected readonly loading = toSignal(this.facade.loadingStatsHistory$, { initialValue: false });
  protected readonly cpuChartTitle = $localize`:@@container-manager-cpuHistoryTitle:CPU`;
  protected readonly memoryChartTitle = $localize`:@@container-manager-memoryHistoryTitle:Memory`;
  protected readonly chartHeight = STATS_CHART_HEIGHT;
  protected readonly cpuChart = computed(() =>
    buildCpuChart(this.points(), $localize`:@@container-manager-cpuSeries:CPU %`),
  );
  protected readonly memoryChart = computed(() =>
    buildMemoryChart(this.points(), $localize`:@@container-manager-memorySeries:Memory`),
  );
}
