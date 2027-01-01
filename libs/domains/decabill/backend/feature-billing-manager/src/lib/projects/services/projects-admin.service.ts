import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';
import type { CatalogPriceInputDto } from '../../dto/catalog-price.dto';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { mapProjectToSearchDocument } from '../../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import { CatalogPricesService } from '../../services/catalog-prices.service';
import { CustomerCurrencyService } from '../../services/customer-currency.service';
import { CustomerReferencesService } from '../../services/customer-references.service';
import { resolveCustomerNamesByUserId } from '../../utils/customer-display-name.util';
import { customerReferencesFromPayload } from '../../utils/customer-reference.utils';
import type {
  BillProjectTimeDto,
  BillProjectTimeResponseDto,
  CreateAdminProjectDto,
  PaginatedAdminProjectsResponseDto,
  ProjectResponseDto,
  ProjectSummaryResponseDto,
  ProjectEffortReportRequestDto,
  ProjectUnbilledTimeBoundsDto,
  UpdateAdminProjectDto,
} from '../dto/project.dto';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel } from '../entities/project.enums';
import { ProjectsRepository } from '../repositories/projects.repository';
import { PROJECT_PRICE_EPSILON, resolveProjectPricing } from '../utils/project-pricing.utils';

import { ProjectBillingTermsService, emptyRatePrices, type ProjectRatePrices } from './project-billing-terms.service';
import { ProjectBillingService } from './project-billing.service';
import { ProjectEffortReportService } from './project-effort-report.service';
import { ProjectsService } from './projects.service';

@Injectable()
export class ProjectsAdminService {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly projectsService: ProjectsService,
    private readonly usersRepository: UsersRepository,
    private readonly projectBillingService: ProjectBillingService,
    private readonly projectEffortReportService: ProjectEffortReportService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingSearchIndexService: BillingSearchIndexService,
    @Optional() private readonly customerProfilesRepository?: CustomerProfilesRepository,
    @Optional() private readonly catalogPrices?: CatalogPricesService,
    @Optional() private readonly billingTerms?: ProjectBillingTermsService,
    @Optional() private readonly customerCurrency?: CustomerCurrencyService,
    @Optional() private readonly customerReferences?: CustomerReferencesService,
  ) {}

  /** Registry entries for the project's references (best effort; the project keeps its own values). */
  private async registerCustomerReferences(project: ProjectEntity): Promise<void> {
    try {
      await this.customerReferences?.registerSnapshot(project.userId, project, { isAdmin: true });
    } catch {
      // The registry is a convenience only.
    }
  }

  async list(
    limit: number,
    offset: number,
    options?: { search?: string; userId?: string },
  ): Promise<PaginatedAdminProjectsResponseDto> {
    const { items, total } = await this.projectsRepository.findAll(limit, offset, options);
    const userIds = [...new Set(items.map((item) => item.userId))];
    const userEmailById = new Map<string, string>();
    const customerNameById = await resolveCustomerNamesByUserId(this.customerProfilesRepository, userIds);

    await Promise.all(
      userIds.map(async (userId) => {
        const user = await this.usersRepository.findByIdForTenant(userId);

        if (user?.email) {
          userEmailById.set(userId, user.email);
        }
      }),
    );

    const terms = await this.projectsService.resolveTerms(items);
    const prices = this.billingTerms ? await this.billingTerms.ratePricesMany(items.map((p) => p.id)) : new Map();

    return {
      items: await Promise.all(
        items.map(async (project, index) => ({
          ...(await this.projectsService.mapListItem(project, terms[index])),
          ...toPriceFields(prices.get(project.id)),
          userEmail: userEmailById.get(project.userId),
          customerName: customerNameById.get(project.userId),
        })),
      ),
      total,
      limit,
      offset,
    };
  }

  async getById(id: string): Promise<ProjectResponseDto & { userEmail?: string; summary: ProjectSummaryResponseDto }> {
    const project = await this.projectsRepository.findByIdOrThrow(id);
    const user = await this.usersRepository.findByIdForTenant(project.userId);
    const summary = await this.projectsService.buildSummary(project);

    return {
      ...(await this.mapResponse(project)),
      userEmail: user?.email,
      summary,
    };
  }

  async getSummary(id: string): Promise<ProjectSummaryResponseDto> {
    const project = await this.projectsRepository.findByIdOrThrow(id);

    return await this.projectsService.buildSummary(project);
  }

  async create(dto: CreateAdminProjectDto): Promise<ProjectResponseDto> {
    const user = await this.usersRepository.findByIdForTenant(dto.userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const pricing = resolveProjectPricing(dto.pricingModel, dto.priceLimitNet);
    // Without a currency the project takes the customer's billing currency (the currency it will be billed in).
    const currency = normalizeCurrency(
      dto.currency ?? (this.customerCurrency ? await this.customerCurrency.resolve(dto.userId) : undefined),
    );
    const ratePrices = this.validateRatePrices(dto, currency, {
      travelPricePerKmNet: dto.travelPricePerKmNet ?? null,
      travelPricePerHourNet: dto.travelPricePerHourNet ?? null,
    });
    const project = await this.projectsRepository.create({
      userId: dto.userId,
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      status: dto.status,
      hourlyRateNet: dto.hourlyRateNet,
      pricingModel: pricing.pricingModel,
      priceLimitNet: pricing.priceLimitNet,
      targetHours: dto.targetHours ?? null,
      currency,
      travelPricePerKmNet: dto.travelPricePerKmNet ?? null,
      travelPricePerHourNet: dto.travelPricePerHourNet ?? null,
      ...customerReferencesFromPayload(dto.customerReferences),
    });

    await this.registerCustomerReferences(project);
    await this.saveRatePrices(project.id, currency, ratePrices);

    this.billingNotificationPublisher.publishProject('project.created', project);
    this.billingSearchIndexService.scheduleUpsert(
      'projects',
      mapProjectToSearchDocument(project, getRequiredTenantId()),
    );

    return await this.mapResponse(project);
  }

  async update(id: string, dto: UpdateAdminProjectDto): Promise<ProjectResponseDto> {
    const project = await this.projectsRepository.findByIdOrThrow(id);
    const billedCount = await this.projectsRepository.countBilledTimeEntries(id);

    if (dto.userId !== undefined && dto.userId !== project.userId) {
      if (billedCount > 0) {
        throw new BadRequestException('Cannot reassign customer after billed time entries exist');
      }

      const user = await this.usersRepository.findByIdForTenant(dto.userId);

      if (!user) {
        throw new NotFoundException('User not found');
      }
    }

    if (dto.hourlyRateNet !== undefined && billedCount > 0 && dto.hourlyRateNet !== Number(project.hourlyRateNet)) {
      throw new BadRequestException('Hourly rate is locked after first bill');
    }

    if (
      dto.currency !== undefined &&
      normalizeCurrency(dto.currency) !== normalizeCurrency(project.currency) &&
      (billedCount > 0 ||
        Number(project.billedAmountNet ?? 0) > 0 ||
        (await this.projectsRepository.countIssuedInvoices(id)) > 0)
    ) {
      // Price limit and billed amount are compared in the project currency; billed amounts cannot be re-denominated.
      throw new BadRequestException('Currency is locked after first bill');
    }

    await this.assertTravelPricesChangeable(project, dto);

    const nextCurrency = normalizeCurrency(dto.currency ?? project.currency);
    const nextTravel = {
      travelPricePerKmNet:
        dto.travelPricePerKmNet !== undefined ? dto.travelPricePerKmNet : toNumberOrNull(project.travelPricePerKmNet),
      travelPricePerHourNet:
        dto.travelPricePerHourNet !== undefined
          ? dto.travelPricePerHourNet
          : toNumberOrNull(project.travelPricePerHourNet),
    };
    const ratePrices = this.validateRatePrices(dto, nextCurrency, nextTravel);

    await this.assertRatePricesChangeable(project, ratePrices, billedCount);

    const pricingChanged = dto.pricingModel !== undefined || dto.priceLimitNet !== undefined;
    const pricing = pricingChanged
      ? resolveProjectPricing(
          dto.pricingModel ?? project.pricingModel,
          dto.priceLimitNet !== undefined
            ? dto.priceLimitNet
            : project.priceLimitNet != null
              ? Number(project.priceLimitNet)
              : null,
        )
      : undefined;

    if (pricing && billedCount > 0) {
      this.assertPricingChangeAllowedAfterBill(project, pricing);
    } else if (pricing && project.billingCurrency) {
      // Billed amounts exist only in the billing currency: the limit is compared at the frozen rate.
      this.assertPricingChangeAllowedAfterBill(project, pricing, true);
    }

    const updated = await this.projectsRepository.update(id, {
      userId: dto.userId,
      name: dto.name?.trim(),
      description: dto.description === undefined ? undefined : (dto.description?.trim() ?? null),
      status: dto.status,
      hourlyRateNet: dto.hourlyRateNet,
      pricingModel: pricing?.pricingModel,
      priceLimitNet: pricing === undefined ? undefined : pricing.priceLimitNet,
      targetHours: dto.targetHours === undefined ? undefined : dto.targetHours,
      currency: dto.currency,
      travelPricePerKmNet: dto.travelPricePerKmNet,
      travelPricePerHourNet: dto.travelPricePerHourNet,
      // References apply to invoices issued from now on (issued invoices keep theirs).
      ...(dto.customerReferences !== undefined ? customerReferencesFromPayload(dto.customerReferences) : {}),
    });

    if (dto.customerReferences !== undefined) {
      await this.registerCustomerReferences(updated);
    }

    await this.saveRatePrices(id, nextCurrency, ratePrices, normalizeCurrency(project.currency) !== nextCurrency);

    this.billingNotificationPublisher.publishProject('project.updated', updated);
    this.billingSearchIndexService.scheduleUpsert(
      'projects',
      mapProjectToSearchDocument(updated, getRequiredTenantId()),
    );

    return await this.mapResponse(updated);
  }

  async delete(id: string): Promise<void> {
    const project = await this.projectsRepository.findByIdOrThrow(id);
    const unbilledCount = await this.projectsRepository.countUnbilledTimeEntries(id);

    if (unbilledCount > 0) {
      throw new BadRequestException('Cannot delete project with unbilled time entries');
    }

    if (typeof this.projectsRepository.countUnbilledTrips === 'function') {
      if ((await this.projectsRepository.countUnbilledTrips(id)) > 0) {
        throw new BadRequestException('Cannot delete project with unbilled trips');
      }
    }

    await this.projectsRepository.delete(id);

    for (const type of RATE_TYPES) {
      await this.catalogPrices?.deleteForTarget(type, id);
    }

    this.billingNotificationPublisher.publishProject('project.deleted', project);
    this.billingSearchIndexService.scheduleDelete('projects', id);
  }

  /** Bills the unbilled effort (time entries and billable trips) of a range. */
  async billEffort(
    projectId: string,
    adminUserId: string,
    dto: BillProjectTimeDto,
  ): Promise<BillProjectTimeResponseDto> {
    return await this.projectBillingService.billUnbilledTime(projectId, adminUserId, dto);
  }

  async billTime(projectId: string, adminUserId: string, dto: BillProjectTimeDto): Promise<BillProjectTimeResponseDto> {
    return await this.projectBillingService.billUnbilledTime(projectId, adminUserId, dto);
  }

  async getUnbilledTimeBounds(projectId: string): Promise<ProjectUnbilledTimeBoundsDto> {
    return await this.projectBillingService.getUnbilledTimeBounds(projectId);
  }

  async generateEffortReport(projectId: string, dto: ProjectEffortReportRequestDto): Promise<Buffer> {
    return await this.projectEffortReportService.generateLivePdf(projectId, dto);
  }

  /** Like the hourly rate, the travel prices are locked once travel of the project was billed. */
  private async assertTravelPricesChangeable(project: ProjectEntity, dto: UpdateAdminProjectDto): Promise<void> {
    const changed = (next: number | null | undefined, current: number | string | null | undefined) =>
      next !== undefined && (next === null ? current != null : current == null || Number(current) !== next);

    if (
      !changed(dto.travelPricePerKmNet, project.travelPricePerKmNet) &&
      !changed(dto.travelPricePerHourNet, project.travelPricePerHourNet)
    ) {
      return;
    }

    if (
      typeof this.projectsRepository.countBilledTrips === 'function' &&
      (await this.projectsRepository.countBilledTrips(project.id)) > 0
    ) {
      throw new BadRequestException('Travel prices are locked after travel was billed');
    }
  }

  /**
   * After the first bill the pricing model is locked (like the hourly rate); the maximum / fixed price may still be
   * adjusted, but never below what has already been invoiced.
   */
  private assertPricingChangeAllowedAfterBill(
    project: ProjectEntity,
    pricing: { pricingModel: ProjectPricingModel; priceLimitNet: number | null },
    limitOnly = false,
  ): void {
    if (!limitOnly && pricing.pricingModel !== (project.pricingModel ?? ProjectPricingModel.HOURLY)) {
      throw new BadRequestException('Pricing model is locked after first bill');
    }

    // The billed amount is in the billing currency; the limit in the project currency (frozen rate between them).
    const fxRate = project.billingCurrency ? Number(project.billingFxRate) || 1 : 1;
    const billedAmountNet = Number(project.billedAmountNet ?? 0) / fxRate;

    if (pricing.priceLimitNet != null && pricing.priceLimitNet - billedAmountNet < -PROJECT_PRICE_EPSILON) {
      throw new BadRequestException(
        `Price limit cannot be lower than the already billed amount of ${billedAmountNet.toFixed(2)}`,
      );
    }
  }

  /** Admin response: the project plus its explicit rates in other currencies. */
  private async mapResponse(project: ProjectEntity): Promise<ProjectResponseDto> {
    const prices = this.billingTerms ? await this.billingTerms.ratePrices(project.id) : undefined;

    return { ...this.projectsService.mapResponse(project), ...toPriceFields(prices) };
  }

  /**
   * Validates the explicit rates of a create / update (own currency excluded, each currency once, decimals); travel
   * rates are dropped when their base price is not set. `undefined` per type = keep the stored rates.
   */
  private validateRatePrices(
    dto: Pick<CreateAdminProjectDto, 'hourlyRatePrices' | 'travelPricePerKmPrices' | 'travelPricePerHourPrices'>,
    currency: string,
    travel: { travelPricePerKmNet: number | null; travelPricePerHourNet: number | null },
  ): Partial<Record<(typeof RATE_TYPES)[number], CatalogPriceInputDto[]>> {
    const out: Partial<Record<(typeof RATE_TYPES)[number], CatalogPriceInputDto[]>> = {};
    const input: Array<[(typeof RATE_TYPES)[number], CatalogPriceInputDto[] | undefined, boolean]> = [
      [CatalogPriceTargetType.PROJECT_HOURLY_RATE, dto.hourlyRatePrices, true],
      [CatalogPriceTargetType.PROJECT_TRAVEL_KM, dto.travelPricePerKmPrices, travel.travelPricePerKmNet != null],
      [CatalogPriceTargetType.PROJECT_TRAVEL_HOUR, dto.travelPricePerHourPrices, travel.travelPricePerHourNet != null],
    ];

    for (const [type, prices, hasBase] of input) {
      if (prices === undefined && hasBase) {
        continue;
      }

      const list = hasBase ? (prices ?? []) : [];
      const seen = new Set<string>();

      for (const price of list) {
        const validated = this.catalogPrices?.validatePrice(type, price.currency, price.amount, currency) ?? price;

        if (seen.has(validated.currency)) {
          throw new BadRequestException(`Currency ${validated.currency} is listed more than once`);
        }

        seen.add(validated.currency);
      }

      out[type] = list;
    }

    return out;
  }

  /**
   * Explicit rates lock with their base rate: hourly rates after the first bill of time, travel rates once travel was
   * billed. Sending the unchanged rates is accepted.
   */
  private async assertRatePricesChangeable(
    project: ProjectEntity,
    next: Partial<Record<(typeof RATE_TYPES)[number], CatalogPriceInputDto[]>>,
    billedCount: number,
  ): Promise<void> {
    if (!this.billingTerms || Object.keys(next).length === 0) {
      return;
    }

    const current = await this.billingTerms.ratePrices(project.id);
    const changed = (type: (typeof RATE_TYPES)[number]) =>
      next[type] !== undefined && !samePrices(current[type], next[type] ?? []);

    if (changed(CatalogPriceTargetType.PROJECT_HOURLY_RATE) && billedCount > 0) {
      throw new BadRequestException('Hourly rate is locked after first bill');
    }

    if (
      (changed(CatalogPriceTargetType.PROJECT_TRAVEL_KM) || changed(CatalogPriceTargetType.PROJECT_TRAVEL_HOUR)) &&
      typeof this.projectsRepository.countBilledTrips === 'function' &&
      (await this.projectsRepository.countBilledTrips(project.id)) > 0
    ) {
      throw new BadRequestException('Travel prices are locked after travel was billed');
    }
  }

  /** Stores the explicit rates; a new base currency drops a stored rate in that currency. */
  private async saveRatePrices(
    projectId: string,
    currency: string,
    prices: Partial<Record<(typeof RATE_TYPES)[number], CatalogPriceInputDto[]>>,
    currencyChanged = false,
  ): Promise<void> {
    if (!this.catalogPrices) {
      return;
    }

    for (const type of RATE_TYPES) {
      const list = prices[type];

      if (list !== undefined) {
        await this.catalogPrices.replaceAll(type, projectId, list, undefined, currency);
      } else if (currencyChanged) {
        await this.catalogPrices.delete(type, projectId, currency).catch(() => undefined);
      }
    }
  }
}

const RATE_TYPES = [
  CatalogPriceTargetType.PROJECT_HOURLY_RATE,
  CatalogPriceTargetType.PROJECT_TRAVEL_KM,
  CatalogPriceTargetType.PROJECT_TRAVEL_HOUR,
] as const;

function toPriceFields(
  prices: ProjectRatePrices | undefined,
): Pick<ProjectResponseDto, 'hourlyRatePrices' | 'travelPricePerKmPrices' | 'travelPricePerHourPrices'> {
  const p = prices ?? emptyRatePrices();

  return {
    hourlyRatePrices: p[CatalogPriceTargetType.PROJECT_HOURLY_RATE],
    travelPricePerKmPrices: p[CatalogPriceTargetType.PROJECT_TRAVEL_KM],
    travelPricePerHourPrices: p[CatalogPriceTargetType.PROJECT_TRAVEL_HOUR],
  };
}

function samePrices(
  a: ReadonlyArray<{ currency: string; amount: number }>,
  b: ReadonlyArray<{ currency: string; amount: number }>,
): boolean {
  const key = (list: ReadonlyArray<{ currency: string; amount: number }>) =>
    list
      .map((p) => `${normalizeCurrency(p.currency, '')}:${Number(p.amount)}`)
      .sort()
      .join('|');

  return key(a) === key(b);
}

function toNumberOrNull(value: number | string | null | undefined): number | null {
  return value == null ? null : Number(value);
}
