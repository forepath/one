import type { ProjectMilestoneResponseDto } from '../../projects/dto/project-milestone.dto';
import type { ProjectTicketResponseDto, ProjectTicketCommentResponseDto } from '../../projects/dto/project-ticket.dto';
import type { ProjectTimeEntryResponseDto } from '../../projects/dto/project-time-entry.dto';
import type { ProjectResponseDto } from '../../projects/dto/project.dto';
import type { ProjectMilestoneEntity } from '../../projects/entities/project-milestone.entity';
import type { ProjectTicketEntity } from '../../projects/entities/project-ticket.entity';
import type { ProjectTimeEntryEntity } from '../../projects/entities/project-time-entry.entity';
import type { ProjectEntity } from '../../projects/entities/project.entity';
import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';
import { toIsoString } from '../utils/event-values.utils';

import type {
  MilestoneNotificationPayload,
  TimeEntryNotificationPayload,
  TicketNotificationPayload,
  TicketCommentNotificationPayload,
} from './projects-events.types';

export function toProjectPayload(project: ProjectEntity | ProjectResponseDto): Record<string, unknown> {
  return {
    id: project.id,
    userId: project.userId,
    name: project.name,
    description: project.description ?? null,
    status: project.status,
    hourlyRateNet: Number(project.hourlyRateNet),
    pricingModel: project.pricingModel ?? 'hourly',
    priceLimitNet: project.priceLimitNet != null ? Number(project.priceLimitNet) : null,
    targetHours: project.targetHours != null ? Number(project.targetHours) : null,
    currency: project.currency,
    // Frozen by the first bill; null before (the customer's billing currency applies).
    billingCurrency: project.billingCurrency ?? null,
    customerReferences:
      'customerReferences' in project ? (project.customerReferences ?? null) : toCustomerReferencesPayload(project),
    createdAt: toIsoString(project.createdAt),
    updatedAt: toIsoString(project.updatedAt),
  };
}

export function toMilestonePayload(
  milestone: ProjectMilestoneEntity | ProjectMilestoneResponseDto | MilestoneNotificationPayload,
): Record<string, unknown> {
  return {
    id: milestone.id,
    projectId: milestone.projectId,
    name: 'name' in milestone ? (milestone.name ?? null) : null,
    description: 'description' in milestone ? (milestone.description ?? null) : null,
    targetDate: 'targetDate' in milestone ? toIsoString(milestone.targetDate) : null,
    sortOrder: 'sortOrder' in milestone ? (milestone.sortOrder ?? null) : null,
    lockedAt: 'lockedAt' in milestone ? toIsoString(milestone.lockedAt) : null,
    createdAt: toIsoString(milestone.createdAt),
    updatedAt: toIsoString(milestone.updatedAt),
  };
}

export function toTimeEntryPayload(
  entry: ProjectTimeEntryEntity | ProjectTimeEntryResponseDto | TimeEntryNotificationPayload,
): Record<string, unknown> {
  return {
    id: entry.id,
    projectId: entry.projectId,
    ticketId: 'ticketId' in entry ? (entry.ticketId ?? null) : null,
    recordedByUserId: 'recordedByUserId' in entry ? (entry.recordedByUserId ?? null) : null,
    // Employee whose hours these are (null = the recording account); never the internal cost rate.
    employeeUserId: 'employeeUserId' in entry ? (entry.employeeUserId ?? null) : null,
    durationMinutes: 'durationMinutes' in entry ? (entry.durationMinutes ?? null) : null,
    description: 'description' in entry ? (entry.description ?? null) : null,
    startedAt: 'startedAt' in entry ? toIsoString(entry.startedAt) : null,
    endedAt: 'endedAt' in entry ? toIsoString(entry.endedAt) : null,
    invoiceId: 'invoiceId' in entry ? (entry.invoiceId ?? null) : null,
    billedAt: 'billedAt' in entry ? toIsoString(entry.billedAt) : null,
    createdAt: toIsoString(entry.createdAt),
  };
}

export function toTicketPayload(
  ticket: ProjectTicketEntity | ProjectTicketResponseDto | TicketNotificationPayload,
): Record<string, unknown> {
  return {
    id: ticket.id,
    projectId: ticket.projectId,
    parentId: 'parentId' in ticket ? (ticket.parentId ?? null) : null,
    milestoneId: 'milestoneId' in ticket ? (ticket.milestoneId ?? null) : null,
    title: 'title' in ticket ? (ticket.title ?? null) : null,
    status: 'status' in ticket ? (ticket.status ?? null) : null,
    priority: 'priority' in ticket ? (ticket.priority ?? null) : null,
    locked: 'locked' in ticket ? (ticket.locked ?? null) : null,
    createdByUserId: 'createdByUserId' in ticket ? (ticket.createdByUserId ?? null) : null,
    createdAt: toIsoString(ticket.createdAt),
    updatedAt: toIsoString(ticket.updatedAt),
  };
}

export function toTicketCommentPayload(
  projectId: string,
  comment: ProjectTicketCommentResponseDto | TicketCommentNotificationPayload,
): Record<string, unknown> {
  return {
    id: comment.id,
    ticketId: comment.ticketId,
    projectId: 'projectId' in comment ? comment.projectId : projectId,
    userId: 'userId' in comment ? (comment.userId ?? null) : null,
    body: comment.body,
    createdAt: toIsoString(comment.createdAt),
  };
}
