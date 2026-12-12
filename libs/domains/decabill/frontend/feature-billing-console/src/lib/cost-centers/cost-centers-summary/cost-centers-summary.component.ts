import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CostCentersFacade, type CostCenterSummary } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcSummaryBarComponent, FpcSummaryCardComponent } from '@forepath/shared/frontend/ui-components';

import { accountingMoney, accountingToday, accountingYearStart } from '../../accounting/accounting-ui';
import { FxNoticeComponent } from '../../shared/fx-notice/fx-notice.component';
import { emptyCostCenterResource } from '../cost-centers-ui';

/**
 * Key figures of the cost accounting (year to date, viewed tenant) below the section tabs of the overview: cost centers,
 * income, expense, result, unassigned volume and active allocation keys.
 */
@Component({
  selector: 'framework-cost-centers-summary',
  standalone: true,
  imports: [FpcSummaryBarComponent, FpcSummaryCardComponent, FxNoticeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cost-centers-summary.component.html',
})
export class CostCentersSummaryComponent implements OnInit {
  private readonly facade = inject(CostCentersFacade);

  readonly centersLabel = $localize`:@@featureCostCentersSummary-centers:Active cost centers`;
  readonly incomeLabel = $localize`:@@featureCostCentersSummary-income:Income (YTD)`;
  readonly expenseLabel = $localize`:@@featureCostCentersSummary-expense:Expense (YTD)`;
  readonly resultLabel = $localize`:@@featureCostCentersSummary-result:Result (YTD)`;
  readonly unassignedLabel = $localize`:@@featureCostCentersSummary-unassigned:Unassigned (YTD)`;
  readonly keysLabel = $localize`:@@featureCostCentersSummary-keys:Allocation keys`;

  private readonly resource = toSignal(this.facade.summary$, {
    initialValue: emptyCostCenterResource<CostCenterSummary>(),
  });
  readonly summary = computed(() => this.resource().data);
  readonly centers = computed(() => {
    const s = this.summary();

    return s ? `${s.activeCostCenters} / ${s.costCenters}` : '-';
  });
  readonly keys = computed(() => {
    const s = this.summary();

    return s ? String(s.activeAllocationKeys) : '-';
  });

  ngOnInit(): void {
    this.facade.load({ key: 'summary', range: { from: accountingYearStart(), to: accountingToday() } });
  }

  money(value: number | null | undefined): string {
    return value === null || value === undefined ? '-' : accountingMoney(value, this.summary()?.currency);
  }
}
