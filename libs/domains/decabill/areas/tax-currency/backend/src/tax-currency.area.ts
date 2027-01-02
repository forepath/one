import {
  CATALOG_PRICES,
  CATALOG_PRICE_VIEWS,
  CURRENCY_PRICING,
  EUR_LIMITS,
  EXCHANGE_RATES,
  EXCHANGE_RATES_ADMIN_SCOPE,
  OSS_THRESHOLD,
  TAX_CALCULATION,
  TAX_CONTEXT,
  VAT_IDS,
} from '@decabill/tax-currency-api';
import { defineDecabillArea } from '@forepath/decabill/backend/util-contributor-host';
import { provideApi } from '@forepath/shared/backend/util-contributors';

import { EcbRatesClient } from './clients/ecb-rates.client';
import { ViesClient } from './clients/vies.client';
import { TAX_CURRENCY_LIVE } from './constants/tax-currency-live.constants';
import { TAX_CURRENCY_SETTINGS } from './constants/tax-currency.settings';
import { AdminCatalogPricesController } from './controllers/admin-catalog-prices.controller';
import { AdminExchangeRatesController } from './controllers/admin-exchange-rates.controller';
import { AdminTaxPreviewController } from './controllers/admin-tax-preview.controller';
import { PublicExchangeRatesController } from './controllers/public-exchange-rates.controller';
import { TaxPreviewController } from './controllers/tax-preview.controller';
import { AccountingFxRateEntity } from './entities/accounting-fx-rate.entity';
import { CatalogPriceEntity } from './entities/catalog-price.entity';
import { OssThresholdLedgerEntity } from './entities/oss-threshold-ledger.entity';
import { TAX_CURRENCY_EVENTS } from './events/tax-currency.events';
import { accountingFxRatesJob } from './jobs/accounting-fx-rates.job';
import { CatalogPricesRepository } from './repositories/catalog-prices.repository';
import { ExchangeRatesRepository } from './repositories/exchange-rates.repository';
import { OssThresholdLedgersRepository } from './repositories/oss-threshold-ledgers.repository';
import { CatalogPriceViewsService } from './services/catalog-price-views.service';
import { CatalogPricesService } from './services/catalog-prices.service';
import { CurrencyPricingService } from './services/currency-pricing.service';
import { EurLimitService } from './services/eur-limit.service';
import { ExchangeRateNoticesService } from './services/exchange-rate-notices.service';
import { ExchangeRateOverviewService } from './services/exchange-rate-overview.service';
import { ExchangeRatesService } from './services/exchange-rates.service';
import { InvoiceTaxContextService } from './services/invoice-tax-context.service';
import { OssThresholdService } from './services/oss-threshold.service';
import { TaxCalculationService } from './services/tax-calculation.service';
import { TaxPreviewService } from './services/tax-preview.service';
import { TaxRateConfigService } from './services/tax-rate-config.service';
import { TaxTreatmentService } from './services/tax-treatment.service';
import { VatIdValidationService } from './services/vat-id-validation.service';

export default defineDecabillArea({
  key: 'tax-currency',
  provides: [
    provideApi(EXCHANGE_RATES, ExchangeRatesService),
    provideApi(TAX_CALCULATION, TaxCalculationService),
    provideApi(TAX_CONTEXT, InvoiceTaxContextService),
    provideApi(OSS_THRESHOLD, OssThresholdService),
    provideApi(VAT_IDS, VatIdValidationService),
    provideApi(CATALOG_PRICES, CatalogPricesService),
    provideApi(CURRENCY_PRICING, CurrencyPricingService),
    provideApi(CATALOG_PRICE_VIEWS, CatalogPriceViewsService),
    provideApi(EUR_LIMITS, EurLimitService),
  ],
  settings: TAX_CURRENCY_SETTINGS,
  scopes: [EXCHANGE_RATES_ADMIN_SCOPE],
  events: TAX_CURRENCY_EVENTS,
  entities: [AccountingFxRateEntity, OssThresholdLedgerEntity, CatalogPriceEntity],
  queueJobs: [accountingFxRatesJob],
  live: [TAX_CURRENCY_LIVE],
  controllers: [
    AdminExchangeRatesController,
    PublicExchangeRatesController,
    TaxPreviewController,
    AdminTaxPreviewController,
    AdminCatalogPricesController,
  ],
  providers: [
    CatalogPricesRepository,
    EcbRatesClient,
    ViesClient,
    ExchangeRatesRepository,
    OssThresholdLedgersRepository,
    ExchangeRateNoticesService,
    ExchangeRateOverviewService,
    TaxRateConfigService,
    TaxTreatmentService,
    TaxPreviewService,
  ],
});
