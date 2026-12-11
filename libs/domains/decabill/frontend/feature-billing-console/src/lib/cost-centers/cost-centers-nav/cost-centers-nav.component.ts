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
  templateUrl: './cost-centers-nav.component.html',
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
