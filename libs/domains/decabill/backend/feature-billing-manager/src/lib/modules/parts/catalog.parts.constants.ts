import { CustomerCloudCatalogSettingsService } from '../../catalog/services/customer-cloud-catalog-settings.service';
import { PlanProvisioningService } from '../../catalog/services/plan-provisioning.service';
import { AddonsController } from '../../controllers/addons.controller';
import { MetersController } from '../../controllers/meters.controller';
import { PricingController } from '../../controllers/pricing.controller';
import { PublicDomainEndingsController } from '../../controllers/public-domain-endings.controller';
import { PublicPlanBuilderController } from '../../controllers/public-plan-builder.controller';
import { PublicServicePlanOfferingsController } from '../../controllers/public-service-plan-offerings.controller';
import { ServicePlanPricesController } from '../../controllers/service-plan-prices.controller';
import { ServicePlansController } from '../../controllers/service-plans.controller';
import { ServiceTypesController } from '../../controllers/service-types.controller';
import { AddonMeterEntity } from '../../entities/addon-meter.entity';
import { AddonEntity } from '../../entities/addon.entity';
import { MeterEntity } from '../../entities/meter.entity';
import { ServicePlanMeterEntity } from '../../entities/service-plan-meter.entity';
import { ServicePlanPriceVariantEntity } from '../../entities/service-plan-price-variant.entity';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServiceTypeMeterEntity } from '../../entities/service-type-meter.entity';
import { ServiceTypeEntity } from '../../entities/service-type.entity';
import { AddonMetersRepository } from '../../repositories/addon-meters.repository';
import { AddonsRepository } from '../../repositories/addons.repository';
import { MetersRepository } from '../../repositories/meters.repository';
import { ServicePlanMetersRepository } from '../../repositories/service-plan-meters.repository';
import { ServicePlanPriceVariantsRepository } from '../../repositories/service-plan-price-variants.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { ServiceTypeMetersRepository } from '../../repositories/service-type-meters.repository';
import { ServiceTypesRepository } from '../../repositories/service-types.repository';
import { AddonChildrenService } from '../../services/addon-children.service';
import { AddonNavigationService } from '../../services/addon-navigation.service';
import { AddonService } from '../../services/addon.service';
import { CancellationPolicyService } from '../../services/cancellation-policy.service';
import { CustomerCatalogPricingService } from '../../services/customer-catalog-pricing.service';
import { IntegratedAddonCatalogService } from '../../services/integrated-addon-catalog.service';
import { MeterService } from '../../services/meter.service';
import { PlanBaseCurrencyService } from '../../services/plan-base-currency.service';
import { PlanInfrastructurePriceService } from '../../services/plan-infrastructure-price.service';
import { PlanOsImageValidationService } from '../../services/plan-os-image-validation.service';
import { PlanPricingPreviewService } from '../../services/plan-pricing-preview.service';
import { PriceRecalcJobHandler } from '../../services/price-recalc.job-handler';
import { PricingService } from '../../services/pricing.service';
import { PublicDomainEndingsService } from '../../services/public-domain-endings.service';
import { PublicPlanBuilderService } from '../../services/public-plan-builder.service';
import { ServicePlanPriceRecalcService } from '../../services/service-plan-price-recalc.service';
import { StartRatesAdminService } from '../../services/start-rates-admin.service';
import { StartRatesService } from '../../services/start-rates.service';
import { WithdrawalPolicyService } from '../../services/withdrawal-policy.service';
import type { AreaModuleParts } from '../types/area-module-parts.types';

/** Parts of the billing module for service types, plans, add-ons and prices. */
export const CATALOG_PARTS = {
  controllers: {
    serviceTypes: [ServiceTypesController],
    addonsAndOffers: [
      AddonsController,
      MetersController,
      PublicServicePlanOfferingsController,
      PublicDomainEndingsController,
      PublicPlanBuilderController,
    ],
    plans: [ServicePlansController, ServicePlanPricesController],
    pricing: [PricingController],
  },
  entities: {
    plans: [ServiceTypeEntity, ServicePlanEntity, ServicePlanMeterEntity, ServiceTypeMeterEntity],
    addons: [AddonEntity, AddonMeterEntity],
    meters: [MeterEntity],
    priceVariants: [ServicePlanPriceVariantEntity],
  },
  providers: [
    CancellationPolicyService,
    WithdrawalPolicyService,
    StartRatesService,
    StartRatesAdminService,
    PlanProvisioningService,
    AddonService,
    AddonChildrenService,
    AddonNavigationService,
    MeterService,
    PlanInfrastructurePriceService,
    ServicePlanPriceVariantsRepository,
    CustomerCatalogPricingService,
    IntegratedAddonCatalogService,
    PlanOsImageValidationService,
    PricingService,
    PlanPricingPreviewService,
    PublicDomainEndingsService,
    PublicPlanBuilderService,
    ServicePlanPriceRecalcService,
    PlanBaseCurrencyService,
    CustomerCloudCatalogSettingsService,
    PriceRecalcJobHandler,
    AddonsRepository,
    AddonMetersRepository,
    ServicePlansRepository,
    ServicePlanMetersRepository,
    ServiceTypeMetersRepository,
    ServiceTypesRepository,
    MetersRepository,
  ],
  exports: [
    CustomerCatalogPricingService,
    CancellationPolicyService,
    PricingService,
    ServicePlanPriceRecalcService,
    PriceRecalcJobHandler,
    ServicePlansRepository,
    ServiceTypesRepository,
  ],
} satisfies AreaModuleParts;
