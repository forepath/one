import { isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable } from '@nestjs/common';

import {
  CustomerCloudAccountMode,
  normalizeCustomerCloudAccountMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import type { PublicDomainEndingDto, PublicDomainPriceDto } from '../dto/public-domain-endings.dto';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { roundCurrencyAmount } from '../utils/currency-amount.util';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { usablePlanProviders } from '../utils/provider-availability.utils';
import { serviceKindOf } from '../utils/service-kind.utils';

import { AddonChildrenService } from './addon-children.service';
import type { AddonInfrastructurePrice } from './addon-module-registry.service';
import { AddonOrderingService } from './addon-ordering.service';
import { AddonService } from './addon.service';
import { CustomerCatalogPricingService } from './customer-catalog-pricing.service';
import { InvoiceTaxContextService } from './invoice-tax-context.service';
import { StartRatesService } from './start-rates.service';
import { TaxCalculationService } from './tax-calculation.service';

/** Price list of the domain endings that can be ordered, priced like the order itself. */
@Injectable()
export class PublicDomainEndingsService {
  constructor(
    private readonly plans: ServicePlansRepository,
    private readonly ordering: AddonOrderingService,
    private readonly catalogPricing: CustomerCatalogPricingService,
    private readonly startRates: StartRatesService,
    private readonly addonChildren: AddonChildrenService,
    private readonly addons: AddonService,
    private readonly taxes: TaxCalculationService,
    private readonly taxContext: InvoiceTaxContextService,
  ) {}

  /** One entry per ending; with several plans the cheapest one. Endings without a price in the currency are left out. */
  async list(currency?: string): Promise<PublicDomainEndingDto[]> {
    const code = this.resolveCurrency(currency);
    // Plans that need an own registrar account are billed by the registrar: the platform has no price list for them.
    const plans = (await this.plans.findAllActiveWithServiceType()).filter(
      (plan) =>
        serviceKindOf(plan.serviceType) === 'domain' &&
        normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode) !== CustomerCloudAccountMode.REQUIRED,
    );
    const cheapest = new Map<string, PublicDomainEndingDto>();

    for (const entry of (await Promise.all(plans.map((plan) => this.endingsOf(plan, code)))).flat()) {
      const known = cheapest.get(entry.ending);

      if (!known || isCheaper(entry, known)) {
        cheapest.set(entry.ending, entry);
      }
    }

    return [...cheapest.values()].sort((a, b) => a.ending.localeCompare(b.ending));
  }

  private async endingsOf(plan: ServicePlanEntity, currency: string): Promise<PublicDomainEndingDto[]> {
    const providers = plan.serviceType ? usablePlanProviders(plan, plan.serviceType) : [];

    if (providers.length === 0) {
      return [];
    }

    const offers = (await this.ordering.forProvider(providers[0])?.listOffers?.(plan, providers)) ?? [];
    // Without daily prices, every ending costs what the plan says.
    const costOf = (price: AddonInfrastructurePrice | undefined) =>
      plan.autoRecalculatePriceDaily === true ? price : undefined;
    // Transfers may go to another registrar than registrations, with its own renewal price.
    const regular = async (action: string) =>
      await this.catalogPricing.planPrices(
        offers.map(({ prices }) => ({ plan, basePriceOverride: costOf(prices[action])?.regular })),
        currency,
      );
    const addons = await this.requiredAddons(plan, providers[0]);
    const addonBases = await this.catalogPricing.addonBasePrices(addons, currency);
    const addonLines = addons.map((addon) => ({
      addonId: addon.id,
      periodPrice: this.catalogPricing.addonPeriodPrice(addon, plan, addonBases.get(addon.id), currency),
    }));

    // An order with an add-on that has no price in the currency is refused.
    if (addonLines.some(({ periodPrice }) => periodPrice === null)) {
      return [];
    }

    const [registerRegular, transferRegular] = [await regular('register'), await regular('transfer')];
    const priceOf = await this.grossPrices(plan, currency);
    const entries = offers.map(async ({ name, prices }, index): Promise<PublicDomainEndingDto | null> => {
      const start = async (price: AddonInfrastructurePrice | undefined, regularNet: number | null) => {
        if (!price || regularNet === null) {
          return null;
        }

        const cost = costOf(price);
        const totals = await this.startRates.orderTotals({
          plan,
          addons,
          currency,
          allowMissing: true,
          eurBase: cost?.regular,
          eurFirstBase: cost?.first,
          regular: { plan: regularNet, addons: addonLines },
        });

        return { ...totals, firstNet: totals.firstNet ?? totals.regularNet };
      };
      const registration = await start(prices['register'], registerRegular[index]);
      const transfer = await start(prices['transfer'], transferRegular[index]);
      const main = registration ?? transfer;

      if (!main) {
        return null;
      }

      return {
        ending: name,
        planId: plan.id,
        currency,
        billingIntervalType: plan.billingIntervalType,
        billingIntervalValue: plan.billingIntervalValue,
        registration: registration && priceOf(registration.firstNet),
        transfer: transfer && priceOf(transfer.firstNet),
        renewal: priceOf(main.regularNet),
        setupFee: main.setupNet > 0 ? priceOf(main.setupNet) : null,
      };
    });

    return (await Promise.all(entries)).filter((entry): entry is PublicDomainEndingDto => entry !== null);
  }

  /** Add-ons every order of the plan contains (its mandatory ones and what they require, for example DNS). */
  private async requiredAddons(plan: ServicePlanEntity, provider: string): Promise<AddonEntity[]> {
    if (!plan.serviceTypeId) {
      return [];
    }

    const config = { provider };
    const { allowedIds, addonIds } = await this.addonChildren.expandPlanOrderAddons({
      plan,
      requestedAddonIds: undefined,
      requestedConfig: config,
      addonsSupported: await this.addons.orderProviderSupportsAddons(plan.serviceTypeId, config, plan),
    });

    return (await this.addons.resolveOrderAddonSelection(plan.serviceTypeId, allowedIds, addonIds, config, plan))
      .compatible;
  }

  private async grossPrices(
    plan: ServicePlanEntity,
    currency: string,
  ): Promise<(amount: number) => PublicDomainPriceDto> {
    const context = await this.taxContext.resolveIssuerDefault();
    const taxCategory = resolvePlanTaxCategory(plan);

    return (amount) => {
      const net = roundCurrencyAmount(amount, currency);

      return {
        net,
        gross: this.taxes.computeLines([{ description: plan.name, quantity: 1, unitPriceNet: net, taxCategory }], {
          taxTreatment: context.treatment,
          forceChargeNonEuIssuerEuB2b: context.forceChargeNonEuIssuerEuB2b,
        }).totalGross,
      };
    };
  }

  private resolveCurrency(currency: string | undefined): string {
    if (typeof currency !== 'string' || currency.trim() === '') {
      return this.catalogPricing.tenantDefaultCurrency();
    }

    const code = normalizeCurrency(currency);

    if (!isKnownCurrency(code)) {
      throw new BadRequestException('Unknown currency');
    }

    return code;
  }
}

function isCheaper(a: PublicDomainEndingDto, b: PublicDomainEndingDto): boolean {
  const start = (entry: PublicDomainEndingDto) =>
    (entry.registration ?? entry.transfer ?? entry.renewal).gross + (entry.setupFee?.gross ?? 0);

  return start(a) === start(b) ? a.renewal.gross < b.renewal.gross : start(a) < start(b);
}
