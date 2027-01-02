import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  Input,
  QueryList,
  ViewChildren,
  inject,
  OnChanges,
  OnInit,
  SimpleChanges,
  computed,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminBillingService,
  CustomerCloudAccountsService,
  ServicePlansFacade,
  type CustomerCloudAccountChoice,
  rateForTaxCategory,
  type InventoryArticle,
  type OfferLineType,
  type ServicePlanResponse,
  type TaxPreviewRates,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { BillingAdminPromotionSelectComponent } from '../../billing-admin-promotion-select/billing-admin-promotion-select.component';
import { isDomainPlan } from '../../domain-plan.util';
import { InventoryArticleSelectComponent } from '../../inventory/inventory-article-select/inventory-article-select.component';
import { inventoryUnitLabel } from '../../inventory/inventory-labels';
import { applyInventoryArticlePrefill } from '../../inventory-line-prefill.util';
import { PricingTotalsSummaryComponent } from '../../pricing-totals-summary/pricing-totals-summary.component';
import type { PricingTotalsLeadingRow } from '../../pricing-totals-summary/pricing-totals.util';
import {
  planAllowsCustomerCloud,
  planCustomerCloudMode,
} from '../../subscriptions/plan-order-configurator/customer-cloud-order.util';
import { PlanOrderConfiguratorComponent } from '../../subscriptions/plan-order-configurator/plan-order-configurator.component';
import {
  createEmptyOfferFormLine,
  isStandardLikeOfferLineType,
  type OfferFormLineItem,
} from '../admin-offer-form.util';
import {
  aggregateOfferDraftPricingSummaries,
  computePlanTemplateOfferLineTotals,
  computeProjectTemplateOfferLineTotals,
  computeStandardOfferLineTotals,
  toOfferLinePricingSummary,
  type OfferLineTotals,
  type PricingTotalsSummary,
} from '../admin-offer-totals.util';

@Component({
  selector: 'framework-admin-offer-line-editor',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BillingAdminPromotionSelectComponent,
    InventoryArticleSelectComponent,
    PlanOrderConfiguratorComponent,
    PricingTotalsSummaryComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './admin-offer-line-editor.component.html',
})
export class AdminOfferLineEditorComponent implements OnInit, OnChanges {
  readonly customerCloudLineLabel = $localize`:@@featureAdminOffers-customerCloudLine:Runs in the customer's cloud account`;
  readonly domainAccountLineLabel = $localize`:@@featureAdminOffers-domainAccountLine:Ordered in the customer's domain account`;
  readonly recommendedCloudAccountLabel = $localize`:@@featureAdminOffers-customerCloudRecommended:Recommended cloud account (optional)`;
  readonly recommendedDomainAccountLabel = $localize`:@@featureAdminOffers-domainAccountRecommended:Recommended domain account (optional)`;

  private readonly servicePlansFacade = inject(ServicePlansFacade);
  private readonly adminBillingService = inject(AdminBillingService);
  private readonly cloudAccountsService = inject(CustomerCloudAccountsService);
  /** Valid accounts of the customer per service type (recommendation choices). */
  private readonly cloudAccountChoices = signal<Record<string, CustomerCloudAccountChoice[]>>({});
  private readonly cloudAccountChoicesRequested = new Set<string>();
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) prefix!: string;
  @Input({ required: true }) lines!: OfferFormLineItem[];
  @Input() customerUserId = '';
  /** Offer currency: service plan lines are EUR-only (subscriptions are billed in EUR). */
  @Input() currency: string | null | undefined = 'EUR';

  @ViewChildren(PlanOrderConfiguratorComponent) private configurators!: QueryList<PlanOrderConfiguratorComponent>;

  readonly lineTypes: OfferLineType[] = ['standard', 'article', 'project_template', 'plan_template'];

  readonly maxPriceLabel = $localize`:@@featureAdminProjects-maxPriceLabel:Maximum price (net)`;
  readonly fixedPriceLabel = $localize`:@@featureAdminProjects-fixedPriceLabel:Fixed price (net)`;

  readonly taxRates = signal<TaxPreviewRates>({ standard: 19, reduced: 7 });
  readonly taxCategoryOptions = computed(() => {
    const rates = this.taxRates();

    return [
      { value: 'standard' as const, label: `Standard (${rates.standard}%)` },
      { value: 'reduced' as const, label: `Reduced (${rates.reduced}%)` },
    ];
  });

  readonly servicePlans = toSignal(this.servicePlansFacade.getServicePlans$(), {
    initialValue: [] as ServicePlanResponse[],
  });

  readonly plansLoading = toSignal(this.servicePlansFacade.getServicePlansLoading$(), { initialValue: false });
  private readonly planPricingRevision = signal(0);

  /** Whether service plan lines can be chosen (offers in EUR only). */
  planTemplatesAllowed(): boolean {
    return !this.currency?.trim() || this.currency.trim().toUpperCase() === 'EUR';
  }

  ngOnInit(): void {
    if (this.servicePlans().length === 0) {
      this.servicePlansFacade.loadServicePlans();
    }

    this.refreshTaxRates(this.customerUserId);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['customerUserId'] && !changes['customerUserId'].firstChange) {
      this.refreshTaxRates(this.customerUserId);
    }
  }

  addLine(): void {
    this.lines.push(createEmptyOfferFormLine());
  }

  removeLine(index: number): void {
    this.lines.splice(index, 1);
  }

  onLineTypeChange(line: OfferFormLineItem, lineType: OfferLineType): void {
    if (isStandardLikeOfferLineType(line.lineType) && isStandardLikeOfferLineType(lineType)) {
      // Generic <-> article keeps quantity, price, unit and VAT; only the article link changes.
      line.lineType = lineType;
      line.inventoryArticleId = null;

      return;
    }

    const next = createEmptyOfferFormLine(lineType);

    next.description = line.description;
    next.scheduledAt = line.scheduledAt;
    Object.assign(line, next);
  }

  onPlanIdChange(line: OfferFormLineItem, planId: string): void {
    line.planId = planId;
    line.requestedConfig = {};
    line.addonIds = [];
    line.addonConfigs = {};
    line.customerCloud = this.lineCloudMode(line) === 'required';
    line.recommendedCloudAccountId = null;
    line.setupFeeNet = null;
    line.firstPeriodNet = null;
  }

  /** One-time plans have a single price. */
  lineHasStartPrices(line: OfferFormLineItem): boolean {
    const plan = this.servicePlans().find((entry) => entry.id === line.planId);

    return !!plan && plan.billingIntervalType !== 'once';
  }

  /** Customer cloud mode of the line's plan (`prohibited` while the plan is unknown). */
  isDomainLine(line: OfferFormLineItem): boolean {
    return isDomainPlan(this.servicePlans().find((entry) => entry.id === line.planId));
  }

  lineCloudMode(line: OfferFormLineItem): 'prohibited' | 'optional' | 'required' {
    const plan = this.servicePlans().find((entry) => entry.id === line.planId);

    return planAllowsCustomerCloud(plan) ? planCustomerCloudMode(plan) : 'prohibited';
  }

  /** Whether the line runs in the customer's cloud account (forced for plans that require it). */
  lineRunsInCustomerCloud(line: OfferFormLineItem): boolean {
    const mode = this.lineCloudMode(line);

    return mode === 'required' || (mode === 'optional' && line.customerCloud);
  }

  onLineCustomerCloudChange(line: OfferFormLineItem, value: boolean, lineIndex?: number): void {
    line.customerCloud = value;

    if (!value) {
      line.recommendedCloudAccountId = null;
    }

    // The line price follows the price set (customer cloud prices before the account is chosen).
    if (lineIndex !== undefined) {
      this.configurators?.find((entry) => entry.lineIndex === lineIndex)?.refreshPricing();
    }
  }

  /** The customer's valid accounts for the line's service type (loaded once per customer and service type). */
  lineCloudAccountChoices(line: OfferFormLineItem): CustomerCloudAccountChoice[] {
    const serviceTypeId = this.servicePlans().find((entry) => entry.id === line.planId)?.serviceTypeId;
    const userId = this.customerUserId?.trim();

    if (!serviceTypeId || !userId) {
      return [];
    }

    const key = `${userId}:${serviceTypeId}`;

    if (!this.cloudAccountChoicesRequested.has(key)) {
      this.cloudAccountChoicesRequested.add(key);
      this.cloudAccountsService
        .adminChoices(userId, serviceTypeId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (choices) => this.cloudAccountChoices.update((map) => ({ ...map, [key]: choices })),
          error: () => this.cloudAccountChoices.update((map) => ({ ...map, [key]: [] })),
        });
    }

    return this.cloudAccountChoices()[key] ?? [];
  }

  isStandardLike(line: OfferFormLineItem): boolean {
    return isStandardLikeOfferLineType(line.lineType);
  }

  /** Prefills price (when the article has a sales price), empty description / unit and VAT; clearing keeps input. */
  onArticlePicked(line: OfferFormLineItem, article: InventoryArticle | null): void {
    applyInventoryArticlePrefill(line, article, inventoryUnitLabel);
  }

  onTaxCategoryChange(line: OfferFormLineItem, value: 'standard' | 'reduced'): void {
    line.taxCategory = value;
  }

  onPlanPricingUpdated(): void {
    this.planPricingRevision.update((value) => value + 1);
  }

  lineTypeLabel(lineType: OfferLineType): string {
    switch (lineType) {
      case 'project_template':
        return $localize`:@@featureAdminOffers-lineTypeProject:Project template`;
      case 'plan_template':
        return $localize`:@@featureAdminOffers-lineTypePlan:Plan template`;
      case 'article':
        return $localize`:@@featureAdminOffers-lineTypeArticle:Article`;
      default:
        return $localize`:@@featureAdminOffers-lineTypeStandard:Generic`;
    }
  }

  lineTitle(lineIndex: number): string {
    return $localize`:@@featureAdminOffers-lineTitle:Line ${lineIndex + 1}:position:`;
  }

  /**
   * Per-line totals only add information when there are several lines or the line has its own
   * breakdown (plan template); otherwise they repeat the modal's totals block (DB-09).
   */
  showLineSummary(line: OfferFormLineItem, lineIndex: number): boolean {
    return this.lines.length > 1 || this.lineLeadingRows(line, lineIndex).length > 0;
  }

  planLabel(plan: ServicePlanResponse): string {
    return plan.name?.trim() || plan.id;
  }

  lineSummary(line: OfferFormLineItem, lineIndex: number): PricingTotalsSummary | null {
    this.planPricingRevision();

    return toOfferLinePricingSummary(this.computeLineTotals(line, lineIndex));
  }

  lineLeadingRows(line: OfferFormLineItem, lineIndex: number): PricingTotalsLeadingRow[] {
    this.planPricingRevision();

    if (line.lineType !== 'plan_template' || !line.planId.trim()) {
      return [];
    }

    return this.configurators?.find((entry) => entry.lineIndex === lineIndex)?.pricingLeadingRows() ?? [];
  }

  linePricingLoading(line: OfferFormLineItem, lineIndex: number): boolean {
    this.planPricingRevision();

    if (line.lineType !== 'plan_template' || !line.planId.trim()) {
      return false;
    }

    return this.configurators?.find((entry) => entry.lineIndex === lineIndex)?.pricingLoading ?? false;
  }

  draftSummary(): PricingTotalsSummary | null {
    this.planPricingRevision();

    const lineTotals = this.lines.map((line, index) => this.computeLineTotals(line, index));

    return aggregateOfferDraftPricingSummaries(lineTotals);
  }

  private computeLineTotals(line: OfferFormLineItem, lineIndex: number): OfferLineTotals | null {
    const taxRates = this.taxRates();

    switch (line.lineType) {
      case 'project_template':
        return computeProjectTemplateOfferLineTotals(line, taxRates);

      case 'plan_template': {
        if (!line.planId.trim()) {
          const taxRate = rateForTaxCategory(taxRates, 'standard');

          return { net: 0, tax: 0, gross: 0, taxRate };
        }

        const configurator = this.configurators?.find((entry) => entry.lineIndex === lineIndex);

        return computePlanTemplateOfferLineTotals(configurator?.pricingPreview() ?? null);
      }

      default:
        return computeStandardOfferLineTotals(line, taxRates);
    }
  }

  private refreshTaxRates(userId?: string): void {
    this.adminBillingService
      .previewTax(userId?.trim() ? { userId: userId.trim() } : {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => this.taxRates.set(preview.rates),
        error: () => undefined,
      });
  }
}
