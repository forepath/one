import { isAdministrativeRole, UsersRepository } from '@forepath/identity/backend';
import { BadRequestException, ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import type { UserInfoFromRequest } from '../../utils/billing-access.utils';
import { getUserFromRequest, type RequestWithUser } from '../../utils/billing-access.utils';
import { getRequiredTenantId } from '../../utils/tenant-query.utils';
import type {
  CreateProjectTimeEntryDto,
  PaginatedProjectTimeEntriesResponseDto,
  ProjectTimeEntryResponseDto,
  UpdateProjectTimeEntryDto,
} from '../dto/project-time-entry.dto';
import type { ProjectTimeEntryEntity } from '../entities/project-time-entry.entity';
import { ProjectTicketsRepository } from '../repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from '../repositories/project-time-entries.repository';
import { ProjectsRepository } from '../repositories/projects.repository';
import { ensureProjectAdmin, ensureProjectReadable, ensureTicketUnlocked } from '../utils/project-access.utils';
import { resolveProjectTimeEntryRange } from '../utils/project-time-entry-range.utils';

import { PROJECTS_BOARD_EVENTS } from './project-board-realtime.constants';
import { ProjectBoardRealtimeService } from './project-board-realtime.service';
import { ProjectBoardSummaryService } from './project-board-summary.service';
import { ProjectCostValuationService } from './project-cost-valuation.service';

@Injectable()
export class ProjectTimeEntriesService {
  private readonly logger = new Logger(ProjectTimeEntriesService.name);

  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly timeEntriesRepository: ProjectTimeEntriesRepository,
    private readonly ticketsRepository: ProjectTicketsRepository,
    private readonly projectBoardRealtime: ProjectBoardRealtimeService,
    private readonly projectBoardSummary: ProjectBoardSummaryService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    @Optional() private readonly usersRepository?: UsersRepository,
    @Optional() private readonly costValuation?: ProjectCostValuationService,
  ) {}

  async list(
    projectId: string,
    limit: number,
    offset: number,
    userInfo: UserInfoFromRequest,
    ticketId?: string | null,
    search?: string | null,
  ): Promise<PaginatedProjectTimeEntriesResponseDto> {
    const project = await this.projectsRepository.findByIdOrThrow(projectId);

    ensureProjectReadable(userInfo, project, 'time_entries:admin');

    if (ticketId) {
      const ticket = await this.ticketsRepository.findByIdOrThrow(ticketId);

      if (ticket.projectId !== projectId) {
        throw new BadRequestException('Ticket does not belong to project');
      }
    }

    const { items, total } = await this.timeEntriesRepository.findAllByProject(
      projectId,
      limit,
      offset,
      ticketId,
      search,
    );
    // The employee of an entry is internal: customers never see it.
    const admin = isAdministrativeRole(userInfo.userRole);

    return {
      items: items.map((e) => this.mapEntry(e, admin)),
      total,
      limit,
      offset,
    };
  }

  async create(
    projectId: string,
    dto: CreateProjectTimeEntryDto,
    req: RequestWithUser,
  ): Promise<ProjectTimeEntryResponseDto> {
    const userInfo = getUserFromRequest(req);
    const project = await this.projectsRepository.findByIdOrThrow(projectId);

    ensureProjectAdmin(userInfo);
    ensureProjectReadable(userInfo, project, 'time_entries:admin');

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    if (dto.ticketId) {
      const ticket = await this.ticketsRepository.findByIdOrThrow(dto.ticketId);

      if (ticket.projectId !== projectId) {
        throw new ForbiddenException('Ticket does not belong to project');
      }

      ensureTicketUnlocked(ticket);
    }

    const employeeUserId = await this.resolveEmployee(dto.employeeUserId, userInfo.userId);
    const range = resolveProjectTimeEntryRange(new Date(dto.startedAt), new Date(dto.endedAt));
    const entry = await this.timeEntriesRepository.create({
      projectId,
      ticketId: dto.ticketId ?? null,
      recordedByUserId: userInfo.userId,
      employeeUserId,
      durationMinutes: range.durationMinutes,
      description: dto.description?.trim() ?? null,
      startedAt: range.startedAt,
      endedAt: range.endedAt,
      recordedAt: range.recordedAt,
    });
    const mapped = this.mapEntry(entry, true);

    await this.valueProject(projectId);
    this.billingNotificationPublisher.publishTimeEntry('time_entry.created', project.userId, mapped);
    this.projectBoardRealtime.emitToProject(projectId, PROJECTS_BOARD_EVENTS.timeEntryUpsert, mapped);

    await this.projectBoardSummary.emitSummaryChanged(project);

    return mapped;
  }

  async update(
    projectId: string,
    entryId: string,
    dto: UpdateProjectTimeEntryDto,
    req: RequestWithUser,
  ): Promise<ProjectTimeEntryResponseDto> {
    const userInfo = getUserFromRequest(req);
    const project = await this.projectsRepository.findByIdOrThrow(projectId);
    const entry = await this.timeEntriesRepository.findByIdOrThrow(entryId);

    if (entry.projectId !== projectId) {
      throw new ForbiddenException('Time entry does not belong to project');
    }

    ensureProjectAdmin(userInfo);
    ensureProjectReadable(userInfo, project, 'time_entries:admin');

    if (entry.billedAt) {
      throw new BadRequestException('Cannot update billed time entry');
    }

    if (dto.ticketId) {
      const ticket = await this.ticketsRepository.findByIdOrThrow(dto.ticketId);

      if (ticket.projectId !== projectId) {
        throw new ForbiddenException('Ticket does not belong to project');
      }

      ensureTicketUnlocked(ticket);
    }

    const patch: Partial<ProjectTimeEntryEntity> = {
      ticketId: dto.ticketId,
      description: dto.description,
    };

    if (dto.employeeUserId !== undefined) {
      const employeeUserId = await this.resolveEmployee(dto.employeeUserId, entry.recordedByUserId);

      if ((employeeUserId ?? null) !== (entry.employeeUserId ?? null)) {
        patch.employeeUserId = employeeUserId;
      }
    }

    if (dto.startedAt !== undefined || dto.endedAt !== undefined) {
      if (!dto.startedAt || !dto.endedAt) {
        throw new BadRequestException('Both start and end time are required when updating the range');
      }

      const range = resolveProjectTimeEntryRange(new Date(dto.startedAt), new Date(dto.endedAt));

      patch.startedAt = range.startedAt;
      patch.endedAt = range.endedAt;
      patch.durationMinutes = range.durationMinutes;
      patch.recordedAt = range.recordedAt;
    }

    // Another employee or day: the frozen internal cost rate no longer applies (valued again right below).
    if (patch.employeeUserId !== undefined || (patch.startedAt && toDay(patch.startedAt) !== toDay(entry.startedAt))) {
      patch.costRateNet = null;
      patch.costCurrency = null;
    }

    const updated = await this.timeEntriesRepository.update(entryId, patch);
    const mapped = this.mapEntry(updated, true);

    await this.valueProject(projectId);
    this.billingNotificationPublisher.publishTimeEntry('time_entry.updated', project.userId, mapped);
    this.projectBoardRealtime.emitToProject(projectId, PROJECTS_BOARD_EVENTS.timeEntryUpsert, mapped);

    await this.projectBoardSummary.emitSummaryChanged(project);

    return mapped;
  }

  async delete(projectId: string, entryId: string, req: RequestWithUser): Promise<void> {
    const userInfo = getUserFromRequest(req);
    const project = await this.projectsRepository.findByIdOrThrow(projectId);
    const entry = await this.timeEntriesRepository.findByIdOrThrow(entryId);

    if (entry.projectId !== projectId) {
      throw new ForbiddenException('Time entry does not belong to project');
    }

    ensureProjectAdmin(userInfo);
    ensureProjectReadable(userInfo, project, 'time_entries:admin');

    if (entry.billedAt) {
      throw new BadRequestException('Cannot delete billed time entry');
    }

    await this.timeEntriesRepository.delete(entryId);

    this.billingNotificationPublisher.publishTimeEntry(
      'time_entry.deleted',
      project.userId,
      this.mapEntry(entry, true),
    );
    this.projectBoardRealtime.emitToProject(projectId, PROJECTS_BOARD_EVENTS.timeEntryRemoved, {
      id: entryId,
      projectId,
    });

    await this.projectBoardSummary.emitSummaryChanged(project);
  }

  /**
   * Employee of a new / changed entry: `undefined` / `null` = the recording account (stored as null); otherwise an
   * admin or manager account of the request tenant (400 for anything else, also for foreign tenants).
   */
  private async resolveEmployee(
    employeeUserId: string | null | undefined,
    recorderUserId: string,
  ): Promise<string | null> {
    if (!employeeUserId || employeeUserId === recorderUserId) {
      return null;
    }

    const user = this.usersRepository ? await this.usersRepository.findByIdForTenant(employeeUserId) : null;

    if (!user || !isAdministrativeRole(user.role)) {
      throw new BadRequestException('Employee must be an admin or manager account');
    }

    return employeeUserId;
  }

  /** Values the project's new hours at the employees' internal rates right away (best effort; the job retries). */
  private async valueProject(projectId: string): Promise<void> {
    try {
      await this.costValuation?.valuePending({ projectId, tenantId: getRequiredTenantId() });
    } catch (error) {
      this.logger.warn(`Valuing time entries of project ${projectId} failed: ${(error as Error).message}`);
    }
  }

  private mapEntry(entry: ProjectTimeEntryEntity, admin = false): ProjectTimeEntryResponseDto {
    return {
      id: entry.id,
      projectId: entry.projectId,
      ticketId: entry.ticketId,
      recordedByUserId: entry.recordedByUserId,
      ...(admin ? { employeeUserId: entry.employeeUserId ?? null } : {}),
      durationMinutes: entry.durationMinutes,
      description: entry.description,
      startedAt: entry.startedAt,
      endedAt: entry.endedAt,
      recordedAt: entry.recordedAt,
      invoiceId: entry.invoiceId,
      billedAt: entry.billedAt,
      createdAt: entry.createdAt,
    };
  }
}

function toDay(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10);
}
