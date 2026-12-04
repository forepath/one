import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FpcTabComponent, FpcTabGroupComponent } from '@forepath/shared/frontend/ui-components';

export type CostCentersSection = 'overview' | 'journal' | 'statistics' | 'allocations' | 'assignments';

export const COST_CENTERS_SECTION_LINKS: Record<CostCentersSection, string> = {
  overview: '/administration/cost-centers',
  journal: '/administration/cost-centers/journal',
  statistics: '/administration/cost-centers/statistics',
  allocations: '/administration/cost-centers/allocations',
  assignments: '/administration/cost-centers/assignments',
};

/** Section tabs of the cost accounting pages. */
@Component({
  selector: 'framework-cost-centers-nav',
  standalone: true,
  imports: [FpcTabGroupComponent, FpcTabComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-tab-group
      class="flex-shrink-0"
      [activeId]="active()"
      (activeIdChange)="navigate($event)"
      i18n-ariaLabel="@@featureCostCentersNav-aria"
      ariaLabel="Cost accounting sections"
      data-testid="cost-centers-nav"
    >
      <fpc-tab id="overview" icon="diagram-3" i18n-label="@@featureCostCentersNav-overview" label="Cost centers" />
      <fpc-tab id="journal" icon="journal-text" i18n-label="@@featureCostCentersNav-journal" label="Journal" />
      <fpc-tab
        id="statistics"
        icon="bar-chart-line"
        i18n-label="@@featureCostCentersNav-statistics"
        label="Statistics"
      />
      <fpc-tab id="allocations" icon="shuffle" i18n-label="@@featureCostCentersNav-allocations" label="Allocations" />
      <fpc-tab
        id="assignments"
        icon="link-45deg"
        i18n-label="@@featureCostCentersNav-assignments"
        label="Assignments"
      />
    </fpc-tab-group>
  `,
})
export class CostCentersNavComponent {
  readonly active = input.required<CostCentersSection>();

  private readonly router = inject(Router);

  navigate(id: string | null): void {
    const section = id as CostCentersSection | null;

    if (section && section !== this.active() && COST_CENTERS_SECTION_LINKS[section]) {
      void this.router.navigateByUrl(COST_CENTERS_SECTION_LINKS[section]);
    }
  }
}
