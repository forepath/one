import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CostCentersFacade, type CostCenterSummary } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcSummaryBarComponent, FpcSummaryCardComponent } from '@forepath/shared/frontend/ui-components';

import { accountingMoney, accountingToday, accountingYearStart } from '../accounting/accounting-ui';
import { FxNoticeComponent } from '../shared/fx-notice.component';

import { emptyCostCenterResource } from './cost-centers-ui';

/**
 * Key figures of the cost accounting (year to date, viewed tenant) below the section tabs of the overview: cost centers,
 * income, expense, result, unassigned volume and active allocation keys.
 */
@Component({
  selector: 'framework-cost-centers-summary',
  standalone: true,
  imports: [FpcSummaryBarComponent, FpcSummaryCardComponent, FxNoticeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fpc-summary-bar [columns]="6" data-testid="cost-centers-summary">
      <fpc-summary-card icon="diagram-3" [label]="centersLabel" [value]="centers()" />
      <fpc-summary-card icon="graph-up-arrow" [label]="incomeLabel" [value]="money(summary()?.income)" />
      <fpc-summary-card icon="graph-down-arrow" [label]="expenseLabel" [value]="money(summary()?.expense)" />
      <fpc-summary-card
        icon="calculator"
        [label]="resultLabel"
        [tone]="(summary()?.result ?? 0) < 0 ? 'danger' : 'success'"
        [value]="money(summary()?.result)"
      />
      <fpc-summary-card
        icon="question-circle"
        [label]="unassignedLabel"
        [tone]="(summary()?.unassignedBookings ?? 0) > 0 ? 'warning' : 'default'"
        [value]="money(summary()?.unassignedAmount)"
      />
      <fpc-summary-card icon="shuffle" [label]="keysLabel" [value]="keys()" />
    </fpc-summary-bar>
    <framework-fx-notice
      [unconverted]="summary()?.unconverted"
      [pendingDocuments]="summary()?.pendingConversion?.documents ?? 0"
      [pendingCurrencies]="summary()?.pendingConversion?.currencies ?? []"
    />
  `,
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
