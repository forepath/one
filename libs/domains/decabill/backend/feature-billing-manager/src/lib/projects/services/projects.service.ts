import type { UserInfoFromRequest } from '@forepath/decabill/backend/util-billing-access';
import { Injectable, Optional } from '@nestjs/common';

import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';
import type {
  PaginatedProjectsResponseDto,
  ProjectListItemDto,
  ProjectResponseDto,
  ProjectSummaryResponseDto,
  ProjectsCatalogSummaryResponseDto,
} from '../dto/project.dto';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectPricingModel, ProjectStatus, ProjectTicketStatus } from '../entities/project.enums';
import { ProjectMilestonesRepository } from '../repositories/project-milestones.repository';
import { ProjectTicketsRepository } from '../repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from '../repositories/project-time-entries.repository';
import { ProjectsRepository, type ProjectTravelTotals } from '../repositories/projects.repository';
import { ensureProjectReadable } from '../utils/project-access.utils';
import { computeMilestoneProgressPercent, isMilestoneComplete } from '../utils/project-milestone-progress.utils';
import {
  computeProjectOpenBillableAmountNet,
  computeProjectRemainingPriceNet,
  computeProjectTravelChargeNet,
  isPriceLimitedPricingModel,
  toProjectPricingTerms,
} from '../utils/project-pricing.utils';

import {
  ProjectBillingTermsService,
  projectInBillingTerms,
  type ProjectBillingTermsResult,
} from './project-billing-terms.service';

const EMPTY_TRAVEL: ProjectTravelTotals = {
  totalKm: 0,
  totalMinutes: 0,
  unbilledKm: 0,
  unbilledMinutes: 0,
  unbilledTrips: 0,
  billedTrips: 0,
  billedAmountNet: 0,
};

function roundAmount(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly milestonesRepository: ProjectMilestonesRepository,
    private readonly ticketsRepository: ProjectTicketsRepository,
    private readonly timeEntriesRepository: ProjectTimeEntriesRepository,
    @Optional() private readonly billingTerms?: ProjectBillingTermsService,
  ) {}

  /** Billing terms of many projects (none without the service, e.g. in unit tests). */
  async resolveTerms(projects: ProjectEntity[]): Promise<Array<ProjectBillingTermsResult | undefined>> {
    return this.billingTerms ? await this.billingTerms.resolveMany(projects) : projects.map(() => undefined);
  }

  async listForUser(
    userId: string,
    limit: number,
    offset: number,
    search?: string,
  ): Promise<PaginatedProjectsResponseDto> {
    const { items, total } = await this.projectsRepository.findAllByUser(userId, limit, offset, search);
    const terms = await this.resolveTerms(items);

    return {
      items: await Promise.all(items.map((project, index) => this.mapListItem(project, terms[index]))),
      total,
      limit,
      offset,
    };
  }

  async getCatalogSummaryForUser(userId: string): Promise<ProjectsCatalogSummaryResponseDto> {
    const [total, active] = await Promise.all([
      this.projectsRepository.countByUserId(userId),
      this.projectsRepository.countByUserIdAndStatus(userId, ProjectStatus.ACTIVE),
    ]);

    return { total, active };
  }

  async getByIdForUser(userInfo: UserInfoFromRequest, projectId: string): Promise<ProjectResponseDto> {
    const project = await this.projectsRepository.findByIdOrThrow(projectId);

    ensureProjectReadable(userInfo, project, 'projects:admin');

    return this.mapResponse(project);
  }

  async getSummary(userInfo: UserInfoFromRequest, projectId: string): Promise<ProjectSummaryResponseDto> {
    const project = await this.projectsRepository.findByIdOrThrow(projectId);

    ensureProjectReadable(userInfo, project, 'projects:admin');

    return await this.buildSummary(project);
  }

  async buildSummary(stored: ProjectEntity): Promise<ProjectSummaryResponseDto> {
    // Amounts in the billing currency (frozen, else the customer's); the project currency while no rate exists.
    const [resolved] = await this.resolveTerms([stored]);
    const project = resolved?.terms ? projectInBillingTerms(stored, resolved.terms) : stored;
    const [totalTrackedMinutes, unbilledMinutes, milestones, tickets, travel] = await Promise.all([
      this.timeEntriesRepository.sumDurationMinutes(project.id),
      this.timeEntriesRepository.sumDurationMinutes(project.id, false),
      this.milestonesRepository.findAllByProject(project.id),
      this.ticketsRepository.findAllByProject(project.id),
      this.travelTotals(project.id),
    ]);
    const openTravelAmountNet = computeProjectTravelChargeNet(project, travel.unbilledKm, travel.unbilledMinutes);
    const billedMinutes = totalTrackedMinutes - unbilledMinutes;
    const pricingTerms = toProjectPricingTerms(project);
    const openBillableAmountNet = computeProjectOpenBillableAmountNet(pricingTerms, unbilledMinutes);
    // Hourly projects keep the historical derivation; price-limited ones report the actually invoiced amount.
    const billedAmountNet = isPriceLimitedPricingModel(pricingTerms.pricingModel)
      ? pricingTerms.billedAmountNet
      : (billedMinutes / 60) * pricingTerms.hourlyRateNet;
    let openTicketCount = 0;
    let doneTicketCount = 0;

    for (const ticket of tickets) {
      if (ticket.status === ProjectTicketStatus.DONE || ticket.status === ProjectTicketStatus.CLOSED) {
        doneTicketCount += 1;
      } else {
        openTicketCount += 1;
      }
    }

    let openMilestoneCount = 0;

    await Promise.all(
      milestones.map(async (milestone) => {
        const counts = await this.ticketsRepository.countByMilestone(milestone.id);
        const progressPercent = computeMilestoneProgressPercent(counts.open, counts.done);

        if (!isMilestoneComplete(progressPercent)) {
          openMilestoneCount += 1;
        }
      }),
    );

    return {
      projectId: project.id,
      amountCurrency: project.currency,
      billingCurrencyUnavailable: resolved && !resolved.terms ? resolved.currency : null,
      billingHourlyRateNet: pricingTerms.hourlyRateNet,
      totalTrackedMinutes,
      unbilledMinutes,
      openBillableAmountNet: roundAmount(openBillableAmountNet + openTravelAmountNet),
      billedAmountNet,
      remainingPriceNet: computeProjectRemainingPriceNet(pricingTerms),
      billingPriceLimitNet: pricingTerms.priceLimitNet ?? null,
      openTicketCount,
      doneTicketCount,
      milestoneCount: milestones.length,
      openMilestoneCount,
      totalTravelKm: travel.totalKm,
      totalTravelMinutes: travel.totalMinutes,
      unbilledTravelKm: travel.unbilledKm,
      unbilledTravelMinutes: travel.unbilledMinutes,
      unbilledTripCount: travel.unbilledTrips,
      openTravelAmountNet,
      billedTravelAmountNet: travel.billedAmountNet,
    };
  }

  /** Travel totals; projects without the fleet tables (unit tests with partial mocks) report none. */
  private async travelTotals(projectId: string): Promise<ProjectTravelTotals> {
    const totals =
      typeof this.projectsRepository.travelTotals === 'function'
        ? await this.projectsRepository.travelTotals(projectId)
        : undefined;

    return totals ?? EMPTY_TRAVEL;
  }

  mapResponse(project: ProjectEntity): ProjectResponseDto {
    return {
      id: project.id,
      userId: project.userId,
      name: project.name,
      description: project.description,
      status: project.status,
      hourlyRateNet: Number(project.hourlyRateNet),
      pricingModel: project.pricingModel ?? ProjectPricingModel.HOURLY,
      priceLimitNet: project.priceLimitNet != null ? Number(project.priceLimitNet) : null,
      targetHours: project.targetHours != null ? Number(project.targetHours) : null,
      currency: project.currency,
      travelPricePerKmNet: project.travelPricePerKmNet != null ? Number(project.travelPricePerKmNet) : null,
      travelPricePerHourNet: project.travelPricePerHourNet != null ? Number(project.travelPricePerHourNet) : null,
      billingCurrency: project.billingCurrency ?? null,
      customerReferences: toCustomerReferencesPayload(project),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    };
  }

  async mapListItem(stored: ProjectEntity, resolved?: ProjectBillingTermsResult): Promise<ProjectListItemDto> {
    const project = resolved?.terms ? projectInBillingTerms(stored, resolved.terms) : stored;
    const unbilledMinutes = await this.timeEntriesRepository.sumDurationMinutes(project.id, false);
    const chargesTravel = project.travelPricePerKmNet != null || project.travelPricePerHourNet != null;
    const travel = chargesTravel ? await this.travelTotals(project.id) : EMPTY_TRAVEL;
    const openBillableAmountNet =
      computeProjectOpenBillableAmountNet(toProjectPricingTerms(project), unbilledMinutes) +
      computeProjectTravelChargeNet(project, travel.unbilledKm, travel.unbilledMinutes);

    return {
      ...this.mapResponse(stored),
      amountCurrency: project.currency,
      unbilledMinutes,
      openBillableAmountNet: roundAmount(openBillableAmountNet),
      unbilledTravelKm: chargesTravel ? travel.unbilledKm : null,
      unbilledTravelMinutes: chargesTravel ? travel.unbilledMinutes : null,
    };
  }
}
