import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  JoinColumn,
} from 'typeorm';

import { DeliveryTermsCode } from '../constants/document-terms.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import { OrderHandling, ServicePlanArticleMode } from '../shop/constants/shop.constants';

import { ServiceTypeEntity } from './service-type.entity';

/** Ordered icon + text line for catalog / ordering UIs (icon is an opaque client-defined key). */
export interface ServicePlanOrderingHighlight {
  icon: string;
  text: string;
}

export enum BillingIntervalType {
  HOUR = 'hour',
  DAY = 'day',
  MONTH = 'month',
  YEAR = 'year',
  /** Charged once at activation (billed in advance); no further periods. The plan runs until cancelled. */
  ONCE = 'once',
}

/** Recurring intervals (everything except `once`); add-ons and usage meters require one. */
export const RECURRING_BILLING_INTERVAL_TYPES: readonly BillingIntervalType[] = [
  BillingIntervalType.HOUR,
  BillingIntervalType.DAY,
  BillingIntervalType.MONTH,
  BillingIntervalType.YEAR,
];

@Entity('billing_service_plans')
export class ServicePlanEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  /** Null when the plan has no service type and deploys nothing. */
  @Column({ type: 'uuid', name: 'service_type_id', nullable: true })
  serviceTypeId!: string | null;

  @ManyToOne(() => ServiceTypeEntity, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'service_type_id' })
  serviceType?: ServiceTypeEntity | null;

  /** Tenant ownership (required when serviceTypeId is null; otherwise mirrors the type). */
  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 255, name: 'name' })
  name!: string;

  @Column({ type: 'text', nullable: true, name: 'description' })
  description?: string;

  @Column({ type: 'enum', enum: BillingIntervalType, name: 'billing_interval_type' })
  billingIntervalType!: BillingIntervalType;

  @Column({ type: 'int', name: 'billing_interval_value' })
  billingIntervalValue!: number;

  @Column({ type: 'int', nullable: true, name: 'billing_day_of_month' })
  billingDayOfMonth?: number;

  @Column({ type: 'boolean', name: 'cancel_at_period_end', default: true })
  cancelAtPeriodEnd!: boolean;

  /** When true, debt is created at period start (prepaid). Default false preserves arrear billing. */
  @Column({ type: 'boolean', name: 'bill_in_advance', default: false })
  billInAdvance!: boolean;

  /**
   * When true, a nightly job refreshes catalog base price from the provider and migrates
   * eligible subscriptions. Default false — explicit opt-in (price adjustments are regulated).
   */
  @Column({ type: 'boolean', name: 'auto_recalculate_price_daily', default: false })
  autoRecalculatePriceDaily!: boolean;

  @Column({ type: 'int', name: 'min_commitment_days', default: 0 })
  minCommitmentDays!: number;

  @Column({ type: 'int', name: 'notice_days', default: 0 })
  noticeDays!: number;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_price' })
  basePrice?: string;

  @Column({ type: 'numeric', precision: 8, scale: 4, nullable: true, name: 'margin_percent' })
  marginPercent?: string;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'margin_fixed' })
  marginFixed?: string;

  /**
   * Currency the admin prices the plan in. EUR (default): `basePrice` / `marginFixed` are entered directly. Other:
   * the entered amounts live in `baseCurrencyBasePrice` / `baseCurrencyMarginFixed`; the canonical EUR columns are
   * derived at the ECB rate when the plan is saved and the customer price in the base currency is kept as explicit
   * catalog price (customers in other currencies get prices derived from EUR, explicit prices win).
   */
  @Column({ type: 'varchar', length: 3, name: 'base_currency', default: 'EUR' })
  baseCurrency!: string;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_currency_base_price' })
  baseCurrencyBasePrice?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_currency_margin_fixed' })
  baseCurrencyMarginFixed?: string | null;

  /** Charged once when the service starts, net in EUR without margins. Null: no setup fee. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'setup_fee' })
  setupFee?: string | null;

  /** Base price (EUR) of the first full interval; null: the regular price, which is the renewal rate. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'first_base_price' })
  firstBasePrice?: string | null;

  /** Entered amounts in a non-EUR base currency (see `baseCurrencyBasePrice`). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_currency_setup_fee' })
  baseCurrencySetupFee?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_currency_first_base_price' })
  baseCurrencyFirstBasePrice?: string | null;

  @Column({ type: 'jsonb', name: 'provider_config_defaults', default: () => "'{}'::jsonb" })
  providerConfigDefaults!: Record<string, unknown>;

  @Column({ type: 'jsonb', name: 'ordering_highlights', default: () => "'[]'::jsonb" })
  orderingHighlights!: ServicePlanOrderingHighlight[];

  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ type: 'boolean', name: 'allow_customer_location_selection', default: false })
  allowCustomerLocationSelection!: boolean;

  @Column({ type: 'boolean', name: 'allow_customer_server_type_selection', default: false })
  allowCustomerServerTypeSelection!: boolean;

  @Column({ type: 'jsonb', name: 'allowed_server_types', default: () => "'[]'::jsonb" })
  allowedServerTypes!: string[];

  /** When true, customers may choose the operating system image at checkout. */
  @Column({ type: 'boolean', name: 'allow_customer_os_image_selection', default: false })
  allowCustomerOsImageSelection!: boolean;

  /**
   * Canonical OS image ids customers may select when allowCustomerOsImageSelection is true.
   * Empty = every catalog image compatible with the provisioning option and addons.
   */
  @Column({ type: 'jsonb', name: 'allowed_os_images', default: () => "'[]'::jsonb" })
  allowedOsImages!: string[];

  /** When true, customers may choose provider from allowedProviders at checkout. */
  @Column({ type: 'boolean', name: 'allow_customer_provider_selection', default: false })
  allowCustomerProviderSelection!: boolean;

  /** Provider ids customers may select when allowCustomerProviderSelection is true (subset of service type). */
  @Column({ type: 'jsonb', name: 'allowed_providers', default: () => "'[]'::jsonb" })
  allowedProviders!: string[];

  /**
   * Whether customers may run the plan's services in their own cloud account (`prohibited` | `optional` |
   * `required`, see `CustomerCloudAccountMode`). Default prohibited.
   */
  @Column({ type: 'varchar', length: 16, name: 'customer_cloud_account_mode', default: 'prohibited' })
  customerCloudAccountMode!: string;

  /**
   * Whether own domains of the plan's services may (`optional`) or must (`required`) be in the customer's own DNS
   * account. Same modes as `customerCloudAccountMode`, independent of it. Default prohibited.
   */
  @Column({ type: 'varchar', length: 16, name: 'customer_dns_account_mode', default: 'prohibited' })
  customerDnsAccountMode!: string;

  /** Price set of customer cloud subscriptions: `standard` (same prices, default) or `custom` (fields below). */
  @Column({ type: 'varchar', length: 16, name: 'customer_cloud_pricing_mode', default: 'standard' })
  customerCloudPricingMode!: string;

  /** Custom pricing: EUR base price; never derived from server types (the customer pays the provider). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_base_price' })
  customerCloudBasePrice?: string | null;

  @Column({ type: 'numeric', precision: 8, scale: 4, nullable: true, name: 'customer_cloud_margin_percent' })
  customerCloudMarginPercent?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_margin_fixed' })
  customerCloudMarginFixed?: string | null;

  /** Custom pricing in a non-EUR base currency: the entered amounts (see `baseCurrencyBasePrice`). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_base_currency_base_price' })
  customerCloudBaseCurrencyBasePrice?: string | null;

  @Column({
    type: 'numeric',
    precision: 12,
    scale: 4,
    nullable: true,
    name: 'customer_cloud_base_currency_margin_fixed',
  })
  customerCloudBaseCurrencyMarginFixed?: string | null;

  /** Setup fee and first rate of the customer cloud price set (custom pricing). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_setup_fee' })
  customerCloudSetupFee?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_first_base_price' })
  customerCloudFirstBasePrice?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_base_currency_setup_fee' })
  customerCloudBaseCurrencySetupFee?: string | null;

  @Column({
    type: 'numeric',
    precision: 12,
    scale: 4,
    nullable: true,
    name: 'customer_cloud_base_currency_first_base_price',
  })
  customerCloudBaseCurrencyFirstBasePrice?: string | null;

  /**
   * Runtime marker of a pricing view (`customerCloudPlanPricingView`): the customer cloud price set is applied, the
   * server type infrastructure base is ignored and explicit prices come from the customer cloud catalog target.
   * Not a column.
   */
  pricingVariant?: 'customer_cloud';

  @Column({
    type: 'enum',
    enum: TaxCategory,
    enumName: 'tax_category_enum',
    name: 'tax_category',
    default: TaxCategory.STANDARD,
  })
  taxCategory!: TaxCategory;

  /** Payment terms: payable within N days (null inherits the global default). */
  @Column({ type: 'int', nullable: true, name: 'payment_due_days' })
  paymentDueDays?: number | null;

  /** Incoterms® 2020 rule or CUSTOM (null inherits the global default). */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'delivery_terms_code' })
  deliveryTermsCode?: DeliveryTermsCode | null;

  /** Named place for an Incoterms rule. */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'delivery_terms_place' })
  deliveryTermsPlace?: string | null;

  /** Free-text delivery terms when deliveryTermsCode is CUSTOM. */
  @Column({ type: 'text', nullable: true, name: 'delivery_terms_text' })
  deliveryTermsText?: string | null;

  /**
   * Articles handed out with the plan. `per_period` entries raise one withdrawal request per issued period invoice;
   * `once` / `lending` entries raise one withdrawal / lending request when the subscription becomes active (accepted
   * separately in the inventory). Open requests reserve stock.
   */
  @Column({ type: 'jsonb', nullable: true, name: 'inventory_articles' })
  inventoryArticles?: ServicePlanInventoryArticle[] | null;

  /** `confirmation`: orders wait in `pending_confirmation` until an administrator confirms them. */
  @Column({ type: 'varchar', length: 16, name: 'order_handling', default: OrderHandling.INSTANT })
  orderHandling!: OrderHandling;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}

export interface ServicePlanInventoryArticle {
  articleId: string;
  quantity: number;
  /** Absent on entries saved before modes existed: `per_period`. */
  mode?: ServicePlanArticleMode;
}

export function servicePlanArticleMode(entry: Pick<ServicePlanInventoryArticle, 'mode'>): ServicePlanArticleMode {
  return entry.mode ?? ServicePlanArticleMode.PER_PERIOD;
}
