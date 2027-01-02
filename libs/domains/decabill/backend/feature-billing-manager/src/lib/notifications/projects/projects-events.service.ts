import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { ProjectMilestoneResponseDto } from '../../projects/dto/project-milestone.dto';
import type { ProjectTicketResponseDto, ProjectTicketCommentResponseDto } from '../../projects/dto/project-ticket.dto';
import type { ProjectTimeEntryResponseDto } from '../../projects/dto/project-time-entry.dto';
import type { ProjectResponseDto } from '../../projects/dto/project.dto';
import type { ProjectMilestoneEntity } from '../../projects/entities/project-milestone.entity';
import type { ProjectTicketEntity } from '../../projects/entities/project-ticket.entity';
import type { ProjectTimeEntryEntity } from '../../projects/entities/project-time-entry.entity';
import type { ProjectEntity } from '../../projects/entities/project.entity';

import {
  toProjectPayload,
  toMilestonePayload,
  toTimeEntryPayload,
  toTicketPayload,
  toTicketCommentPayload,
} from './projects-event-payloads';
import type {
  ProjectsEventType,
  MilestoneNotificationPayload,
  TimeEntryNotificationPayload,
  TicketNotificationPayload,
  TicketCommentNotificationPayload,
} from './projects-events.types';

@Injectable()
export class ProjectsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: ProjectsEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  publishProject(
    type: 'project.created' | 'project.updated' | 'project.deleted',
    project: ProjectEntity | ProjectResponseDto,
  ): void {
    this.events.publish(type, toProjectPayload(project), project.userId);
  }

  publishMilestone(
    type: 'milestone.created' | 'milestone.updated' | 'milestone.deleted',
    projectUserId: string,
    milestone: ProjectMilestoneEntity | ProjectMilestoneResponseDto | MilestoneNotificationPayload,
  ): void {
    this.events.publish(type, toMilestonePayload(milestone), projectUserId);
  }

  publishTimeEntry(
    type: 'time_entry.created' | 'time_entry.updated' | 'time_entry.deleted',
    projectUserId: string,
    entry: ProjectTimeEntryEntity | ProjectTimeEntryResponseDto | TimeEntryNotificationPayload,
  ): void {
    this.events.publish(type, toTimeEntryPayload(entry), projectUserId);
  }

  publishTicket(
    type: 'ticket.created' | 'ticket.updated' | 'ticket.deleted',
    projectUserId: string,
    ticket: ProjectTicketEntity | ProjectTicketResponseDto | TicketNotificationPayload,
  ): void {
    this.events.publish(type, toTicketPayload(ticket), projectUserId);
  }

  publishTicketComment(
    projectUserId: string,
    projectId: string,
    comment: ProjectTicketCommentResponseDto | TicketCommentNotificationPayload,
  ): void {
    this.events.publish('ticket.comment.created', toTicketCommentPayload(projectId, comment), projectUserId);
  }
}
