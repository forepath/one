import type { AddonImplementationType } from '@forepath/decabill/backend/util-contributor-host';
import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

import { BillingIntervalType } from './service-plan.entity';

export type { AddonImplementationType };

@Entity('billing_addons')
@Unique('uq_billing_addons_tenant_key', ['tenantId', 'key'])
export class AddonEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 100, name: 'key' })
  key!: string;

  @Column({ type: 'varchar', length: 255, name: 'name' })
  name!: string;

  @Column({ type: 'text', nullable: true, name: 'description' })
  description?: string | null;

  @Column({ type: 'varchar', length: 32, name: 'implementation_type' })
  implementationType!: AddonImplementationType;

  /** Registry key for DYNAMIC_ADDON_MODULES when implementationType is module. */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'module_key' })
  moduleKey?: string | null;

  /** Script appended after primary cloud-init user-data when implementationType is script. */
  @Column({ type: 'text', nullable: true, name: 'script_template' })
  scriptTemplate?: string | null;

  /**
   * Optional reverse script run over SSH when removing a script addon mid-life.
   * Empty / null = status-only teardown (no remote undo).
   */
  @Column({ type: 'text', nullable: true, name: 'deprovision_script_template' })
  deprovisionScriptTemplate?: string | null;

  /**
   * Optional metrics script (script addons) run over SSH on a schedule: prints the standard metrics JSON
   * (`{"charts":[{"key","title","unit","series":[{"key","label","value"}]}]}`); samples are stored and charted.
   */
  @Column({ type: 'text', nullable: true, name: 'metrics_script_template' })
  metricsScriptTemplate?: string | null;

  /** JSON schema for addon config; `environmentVariables` drives admin defaults and order fields. */
  @Column({ type: 'jsonb', name: 'config_schema', default: () => "'{}'::jsonb" })
  configSchema!: Record<string, unknown>;

  @Column({
    type: 'text',
    nullable: true,
    name: 'config_default_values',
    transformer: createJsonAes256GcmTransformer(),
  })
  configDefaultValues?: Record<string, string>;

  /** Empty = compatible with all providers that support addons. */
  @Column({ type: 'jsonb', name: 'compatible_providers', default: () => "'[]'::jsonb" })
  compatibleProviders!: string[];

  /** OS images the addon works on: canonical ids, globs (ubuntu-*) or comparators (ubuntu>=24.04). Empty = all. */
  @Column({ type: 'jsonb', name: 'compatible_os_images', default: () => "'[]'::jsonb" })
  compatibleOsImages!: string[];

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_price' })
  basePrice?: string | null;

  /**
   * Currency the admin prices the addon in (default EUR). Other: `baseCurrencyBasePrice` holds the entered price, the
   * canonical EUR `basePrice` is derived at the ECB rate on save and the entered price is kept as managed explicit price.
   */
  @Column({ type: 'varchar', length: 3, name: 'base_currency', default: 'EUR' })
  baseCurrency!: string;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'base_currency_base_price' })
  baseCurrencyBasePrice?: string | null;

  /** Charged once when the service starts, net in EUR. Null: no setup fee. */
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

  /** Price set on customer cloud subscriptions: `standard` (same price, default) or `custom`. */
  @Column({ type: 'varchar', length: 16, name: 'customer_cloud_pricing_mode', default: 'standard' })
  customerCloudPricingMode!: string;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_base_price' })
  customerCloudBasePrice?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_base_currency_base_price' })
  customerCloudBaseCurrencyBasePrice?: string | null;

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

  /** Runtime marker of a customer cloud pricing view (`customerCloudAddonPricingView`). Not a column. */
  pricingVariant?: 'customer_cloud';

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'price_interval_type' })
  priceIntervalType?: BillingIntervalType | null;

  @Column({ type: 'int', nullable: true, name: 'price_interval_value' })
  priceIntervalValue?: number | null;

  /** Addons selected together with this addon (see utils/addon-children.utils.ts). */
  @Column({ type: 'jsonb', name: 'child_addon_ids', default: () => "'[]'::jsonb" })
  childAddonIds!: string[];

  /** Subset of childAddonIds that cannot be deselected while this addon is selected. */
  @Column({ type: 'jsonb', name: 'mandatory_child_addon_ids', default: () => "'[]'::jsonb" })
  mandatoryChildAddonIds!: string[];

  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  /**
   * Catalog add-on of an integrated (first-party) module: kept by Decabill (registered on startup), always active, not
   * deletable; key, implementation type and module key are locked.
   */
  @Column({ type: 'boolean', name: 'is_integrated', default: false })
  isIntegrated!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
