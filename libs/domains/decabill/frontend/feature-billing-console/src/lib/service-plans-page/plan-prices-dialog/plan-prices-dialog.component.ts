import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ServicePlansService,
  formatBillingProviderLocationLabel,
  type ProviderDetail,
  type ServicePlanPriceChange,
  type ServicePlanPriceVariant,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import {
  FpcAlertComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { getProviderDisplayName } from '../../billing-status-labels';

import {
  lastPriceRun,
  planPriceRows,
  subscriptionPriceRows,
  type PlanPriceRow,
  type PlanSubscriptionPriceRow,
} from './plan-prices.util';

const EUR = 'EUR';

/**
 * Provider prices behind plans with daily recalculation. With a plan: its stored prices per provider, region and server
 * type; without one: every plan the next run changes. Both list the subscriptions that would get a new price.
 */
@Component({
  selector: 'framework-plan-prices-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcDataTableComponent, FpcEmptyStateComponent, FpcItemCardComponent, FpcModalComponent],
  templateUrl: './plan-prices-dialog.component.html',
})
export class PlanPricesDialogComponent {
  private readonly service = inject(ServicePlansService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Null: every plan with daily recalculation. */
  readonly plan = input<ServicePlanResponse | null>(null);
  readonly providers = input<readonly ProviderDetail[]>([]);

  readonly stored = signal<ServicePlanPriceVariant[]>([]);
  readonly storedLoading = signal(false);
  readonly storedError = signal<string | null>(null);
  readonly changes = signal<ServicePlanPriceChange[]>([]);
  readonly changesLoading = signal(false);
  readonly changesError = signal<string | null>(null);
  private requests: Subscription[] = [];

  readonly plansTitle = $localize`:@@featureServicePlans-pricesPlansTitle:Plans with daily recalculation`;
  readonly subscriptionsTitle = $localize`:@@featureServicePlans-pricesSubscriptionsTitle:Subscriptions with a new price`;
  readonly emptyPrices = $localize`:@@featureServicePlans-pricesEmpty:No prices available for this plan.`;
  readonly emptyPlans = $localize`:@@featureServicePlans-pricesPlansEmpty:No plan uses daily recalculation.`;
  readonly emptySubscriptions = $localize`:@@featureServicePlans-pricesSubscriptionsEmpty:The next run changes no subscription.`;
  private readonly storedFailed = $localize`:@@featureServicePlans-pricesLoadFailed:The stored prices could not be loaded.`;
  private readonly changesFailed = $localize`:@@featureServicePlans-pricesChangesFailed:The changes of the next run could not be calculated.`;
  private readonly orderableLabel = $localize`:@@featureServicePlans-pricesOrderable:Orderable`;
  private readonly inUseLabel = $localize`:@@featureServicePlans-pricesInUse:Existing subscriptions only`;
  private readonly unavailableLabel = $localize`:@@featureServicePlans-pricesUnavailable:Not available`;
  private readonly oldPriceLabel = $localize`:@@featureServicePlans-pricesColCurrent:Current price`;
  private readonly newPriceLabel = $localize`:@@featureServicePlans-pricesColNext:After the next run`;
  private readonly planLabel = $localize`:@@featureServicePlans-pricesColPlan:Plan`;

  readonly title = computed(() => {
    const plan = this.plan();

    return plan
      ? $localize`:@@featureServicePlans-pricesDialogTitle:Provider prices of ${plan.name}:planName:`
      : $localize`:@@featureServicePlans-pricesChangesTitle:Next price recalculation`;
  });
  readonly pricesTitle = computed(() => {
    const lastRun = lastPriceRun(this.stored());

    return lastRun
      ? $localize`:@@featureServicePlans-pricesCardTitleRun:Prices (last run: ${formatBillingDate(lastRun)}:date:)`
      : $localize`:@@featureServicePlans-pricesCardTitleNoRun:Prices (no run yet)`;
  });
  readonly priceRows = computed(() => planPriceRows(this.stored(), this.plan() ? this.changes()[0] : null));
  readonly subscriptionRows = computed(() => subscriptionPriceRows(this.changes()));

  readonly priceColumns: readonly FpcTableColumn<PlanPriceRow>[] = [
    {
      id: 'serverType',
      label: $localize`:@@featureServicePlans-pricesColServerType:Server type`,
      value: (row) => row.serverType,
      required: true,
    },
    {
      id: 'region',
      label: $localize`:@@featureServicePlans-pricesColRegion:Region`,
      value: (row) => formatBillingProviderLocationLabel(row.region, undefined, row.providerId),
    },
    {
      id: 'basePrice',
      label: $localize`:@@featureServicePlans-pricesColBase:Provider price (monthly)`,
      value: (row) => this.money(row.basePrice),
      sortable: false,
      align: 'end',
    },
    {
      id: 'periodPrice',
      label: $localize`:@@featureServicePlans-pricesColPeriod:Plan price with margins`,
      value: (row) => this.money(row.periodPrice),
      sortable: false,
      align: 'end',
    },
    {
      id: 'next',
      label: $localize`:@@featureServicePlans-pricesColNextBase:Provider price after the next run`,
      value: (row) => this.money(row.nextBasePrice),
      sortable: false,
      align: 'end',
    },
    {
      id: 'availability',
      label: $localize`:@@featureServicePlans-pricesColAvailability:Availability`,
      value: (row) =>
        !row.isAvailable ? this.unavailableLabel : row.isOrderable ? this.orderableLabel : this.inUseLabel,
    },
  ];

  readonly planColumns: readonly FpcTableColumn<ServicePlanPriceChange>[] = [
    { id: 'plan', label: this.planLabel, value: (row) => row.planName, required: true },
    {
      id: 'old',
      label: this.oldPriceLabel,
      value: (row) => this.money(row.oldPeriodPriceNet),
      sortable: false,
      align: 'end',
    },
    {
      id: 'new',
      label: this.newPriceLabel,
      value: (row) => this.money(row.newPeriodPriceNet),
      sortable: false,
      align: 'end',
    },
    {
      id: 'subscriptions',
      label: $localize`:@@featureServicePlans-pricesColSubscriptions:Subscriptions affected`,
      value: (row) => row.subscriptions.length,
      align: 'end',
    },
  ];

  readonly subscriptionColumns = computed<readonly FpcTableColumn<PlanSubscriptionPriceRow>[]>(() => [
    {
      id: 'subscription',
      label: $localize`:@@featureServicePlans-pricesColSubscription:Subscription`,
      value: (row) => row.subscriptionNumber,
      required: true,
    },
    ...(this.plan()
      ? []
      : [{ id: 'plan', label: this.planLabel, value: (row: PlanSubscriptionPriceRow) => row.planName }]),
    {
      id: 'old',
      label: this.oldPriceLabel,
      value: (row) => this.money(row.oldPrice, row.currency),
      sortable: false,
      align: 'end',
    },
    {
      id: 'new',
      label: this.newPriceLabel,
      value: (row) => this.money(row.newPrice, row.currency),
      sortable: false,
      align: 'end',
    },
  ]);

  readonly providerOf = (row: PlanPriceRow): string => row.providerId;
  readonly planIdOf = (row: ServicePlanPriceChange): string => row.planId;
  readonly providerLabel = (providerId: string): string => getProviderDisplayName(providerId, [...this.providers()]);

  constructor() {
    effect(() => {
      const open = this.open();
      const plan = this.plan();

      untracked(() => this.load(open ? plan : undefined));
    });
    this.destroyRef.onDestroy(() => this.cancel());
  }

  /** `undefined`: dialog closed. */
  private load(plan: ServicePlanResponse | null | undefined): void {
    this.cancel();
    this.stored.set([]);
    this.changes.set([]);
    this.storedError.set(null);
    this.changesError.set(null);

    if (plan === undefined) {
      return;
    }

    if (plan) {
      this.storedLoading.set(true);
      this.requests.push(
        this.service
          .listPlanPriceVariants(plan.id)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: (rows) => {
              this.stored.set(rows);
              this.storedLoading.set(false);
            },
            error: () => {
              this.storedError.set(this.storedFailed);
              this.storedLoading.set(false);
            },
          }),
      );
    }

    this.changesLoading.set(true);
    this.requests.push(
      this.service
        .previewPlanPriceChanges(plan?.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (rows) => {
            this.changes.set(rows);
            this.changesLoading.set(false);
          },
          error: () => {
            this.changesError.set(this.changesFailed);
            this.changesLoading.set(false);
          },
        }),
    );
  }

  private cancel(): void {
    this.requests.forEach((request) => request.unsubscribe());
    this.requests = [];
    this.storedLoading.set(false);
    this.changesLoading.set(false);
  }

  private money(amount: number | null, currency = EUR): string {
    return amount === null ? '-' : formatBillingMoney(amount, currency);
  }
}
