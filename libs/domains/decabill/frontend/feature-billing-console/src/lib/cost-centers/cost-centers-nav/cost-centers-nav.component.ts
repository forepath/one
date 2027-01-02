import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { type FpcSectionTab, FpcSectionTabsComponent } from '@forepath/shared/frontend/ui-components';

export type CostCentersSection = 'overview' | 'journal' | 'statistics' | 'allocations' | 'assignments';

/** Section tabs of the cost accounting pages. */
@Component({
  selector: 'framework-cost-centers-nav',
  standalone: true,
  imports: [FpcSectionTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cost-centers-nav.component.html',
})
export class CostCentersNavComponent {
  readonly active = input.required<CostCentersSection>();

  protected readonly tabs: readonly FpcSectionTab[] = [
    {
      id: 'overview',
      label: $localize`:@@featureCostCentersNav-overview:Cost centers`,
      link: '/administration/cost-centers',
      icon: 'diagram-3',
    },
    {
      id: 'journal',
      label: $localize`:@@featureCostCentersNav-journal:Journal`,
      link: '/administration/cost-centers/journal',
      icon: 'journal-text',
    },
    {
      id: 'statistics',
      label: $localize`:@@featureCostCentersNav-statistics:Statistics`,
      link: '/administration/cost-centers/statistics',
      icon: 'bar-chart-line',
    },
    {
      id: 'allocations',
      label: $localize`:@@featureCostCentersNav-allocations:Allocations`,
      link: '/administration/cost-centers/allocations',
      icon: 'shuffle',
    },
    {
      id: 'assignments',
      label: $localize`:@@featureCostCentersNav-assignments:Assignments`,
      link: '/administration/cost-centers/assignments',
      icon: 'link-45deg',
    },
  ];
}
