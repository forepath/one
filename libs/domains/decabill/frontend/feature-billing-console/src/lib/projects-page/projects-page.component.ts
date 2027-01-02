import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { ProjectsFacade, type ProjectListItem } from '@forepath/decabill/frontend/data-access-billing-console';
import { dbCopyIdItem, dbOpenItem } from '@forepath/decabill/frontend/ui-texts';
import {
  fpcCopyText,
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  formatProjectMinutes,
  formatProjectOpenBillableAmount,
  formatProjectPriceLimitBadge,
  formatProjectPricing,
  formatProjectUnbilledTravel,
} from '../billing-status-labels';
import { dbServerPaging } from '../shared/server-paging';
import { projectState } from '../shared/table-states';
import { VehicleBadgeRowComponent } from '../vehicles/vehicle-badge-row/vehicle-badge-row.component';

/** Customer projects: one server-paged table (state, project, pricing, unbilled time and travel, open amount). */
@Component({
  selector: 'framework-projects-page',
  standalone: true,
  imports: [
    FpcBadgeComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    VehicleBadgeRowComponent,
  ],
  templateUrl: './projects-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './projects-page.component.scss',
})
export class ProjectsPageComponent {
  readonly pageTitle = $localize`:@@featureProjects-title:Projects`;
  readonly searchPlaceholder = $localize`:@@featureProjects-searchPlaceholder:Search projects`;

  readonly facade = inject(ProjectsFacade);
  private readonly router = inject(Router);

  readonly projects = toSignal(this.facade.projects$, { initialValue: [] as ProjectListItem[] });
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  readonly error = toSignal(this.facade.error$, { initialValue: null });

  /** Search + page + page size → `GET /projects?limit&offset&search` (replace-page). */
  readonly paging = dbServerPaging((query) => this.facade.loadProjects(query));

  readonly columns: FpcTableColumn<ProjectListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureProjects-colStatus:Status`,
      type: 'state',
      state: (project) => projectState(project.status),
    },
    {
      id: 'name',
      label: $localize`:@@featureProjects-colProject:Project`,
      value: (project) => project.name,
      required: true,
      priority: 1,
    },
    {
      id: 'rate',
      label: $localize`:@@featureProjects-colPricing:Pricing`,
      value: (project) => formatProjectPricing(project),
      align: 'end',
      priority: 2,
    },
    {
      id: 'unbilled',
      label: $localize`:@@featureProjects-colUnbilledWork:Unbilled work`,
      value: (project) => formatProjectMinutes(project.unbilledMinutes),
      align: 'end',
      priority: 1,
    },
    {
      id: 'unbilledTravel',
      label: $localize`:@@featureProjects-colUnbilledTravel:Unbilled travel`,
      value: (project) => formatProjectUnbilledTravel(project),
      align: 'end',
      priority: 2,
    },
    {
      id: 'open',
      label: $localize`:@@featureProjects-colOpenAmount:Open amount`,
      value: (project) =>
        formatProjectOpenBillableAmount(project.openBillableAmountNet, project.amountCurrency ?? project.currency),
      align: 'end',
      priority: 2,
    },
  ];

  /** Pricing column: the rate as text, a capped project's limit as a badge next to it (no joined text). */
  readonly pricing = (project: ProjectListItem): string => formatProjectPricing(project);
  readonly priceLimit = (project: ProjectListItem): string | null => formatProjectPriceLimitBadge(project);

  readonly projectLink = (project: ProjectListItem): string => `/projects/${encodeURIComponent(project.id)}/board`;
  readonly rowMenu = (): FpcMenuItem[] => [dbOpenItem(), dbCopyIdItem()];

  onRowAction(project: ProjectListItem, action: string): void {
    if (action === 'open') void this.router.navigateByUrl(this.projectLink(project));
    else if (action === 'copy-id') fpcCopyText(project.id);
  }
}
