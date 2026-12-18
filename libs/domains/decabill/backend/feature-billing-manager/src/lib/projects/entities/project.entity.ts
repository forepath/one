import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { ProjectMilestoneEntity } from './project-milestone.entity';
import { ProjectTicketEntity } from './project-ticket.entity';
import { ProjectTimeEntryEntity } from './project-time-entry.entity';
import { ProjectPricingModel, ProjectStatus } from './project.enums';

@Entity('billing_projects')
export class ProjectEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({
    type: 'enum',
    enum: ProjectStatus,
    enumName: 'project_status_enum',
    default: ProjectStatus.ACTIVE,
  })
  status!: ProjectStatus;

  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'hourly_rate_net' })
  hourlyRateNet!: number;

  @Column({
    type: 'enum',
    enum: ProjectPricingModel,
    enumName: 'project_pricing_model_enum',
    default: ProjectPricingModel.HOURLY,
    name: 'pricing_model',
  })
  pricingModel!: ProjectPricingModel;

  /** Maximum price (`capped`) or fixed price (`fixed`), net; null for `hourly`. */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'price_limit_net', nullable: true })
  priceLimitNet?: number | null;

  /**
   * Cumulative net amount invoiced for this project's tracked time (custom invoice lines excluded).
   * Never written by `save()` (`update: false`), only via {@link ProjectsRepository.incrementBilledAmountNet}, so a
   * concurrent project edit cannot overwrite it with a stale value.
   */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'billed_amount_net', default: 0, update: false })
  billedAmountNet!: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, name: 'target_hours', nullable: true })
  targetHours?: number | null;

  /** Base currency of the project's rates, price limit and (until the first bill) of its figures. */
  @Column({ type: 'varchar', length: 10, default: 'EUR' })
  currency!: string;

  /**
   * Currency the project is billed in, frozen by the first bill (the customer's billing currency on that day; like a
   * subscription's price basis). Null until then: open amounts are previewed in the customer's current currency.
   * Written only via {@link ProjectsRepository.freezeBillingCurrency} (`update: false`).
   */
  @Column({ type: 'varchar', length: 3, name: 'billing_currency', nullable: true, update: false })
  billingCurrency?: string | null;

  /**
   * Units of `billingCurrency` per 1 unit of `currency`, frozen with it (1 when both are equal). Converts the base
   * rates without an explicit price in the billing currency and the price limit.
   */
  @Column({ type: 'decimal', precision: 18, scale: 8, name: 'billing_fx_rate', nullable: true, update: false })
  billingFxRate?: number | string | null;

  @Column({ type: 'date', name: 'billing_fx_rate_date', nullable: true, update: false })
  billingFxRateDate?: string | Date | null;

  /** Billable travel: net price per kilometre of business trips on the project (null = not charged). */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'travel_price_per_km_net', nullable: true })
  travelPricePerKmNet?: number | null;

  /** Billable travel: net price per hour driven (null = not charged). */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'travel_price_per_hour_net', nullable: true })
  travelPricePerHourNet?: number | null;

  /** Customer's purchase order reference ("your reference", BT-13); see `CustomerReferenceSnapshot`. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_order_reference' })
  customerOrderReference?: string | null;

  /** Date of the customer's order (printed with the order reference). */
  @Column({ type: 'date', nullable: true, name: 'customer_order_date' })
  customerOrderDate?: string | null;

  /** Customer's contract reference (BT-12). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_contract_reference' })
  customerContractReference?: string | null;

  /** Customer's project reference (BT-11). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_project_reference' })
  customerProjectReference?: string | null;

  /** Buyer reference (BT-10) of this document; overrides the customer profile value. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'buyer_reference' })
  buyerReference?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;

  @OneToMany(() => ProjectMilestoneEntity, (m) => m.project)
  milestones?: ProjectMilestoneEntity[];

  @OneToMany(() => ProjectTicketEntity, (t) => t.project)
  tickets?: ProjectTicketEntity[];

  @OneToMany(() => ProjectTimeEntryEntity, (e) => e.project)
  timeEntries?: ProjectTimeEntryEntity[];
}
