import type { BillingNotificationEventType } from '../billing-notification.events';

export type MilestoneNotificationPayload = {
  id: string;
  projectId: string;
  name?: string | null;
  description?: string | null;
  targetDate?: string | null;
  sortOrder?: number | null;
  lockedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type TimeEntryNotificationPayload = {
  id: string;
  projectId: string;
  ticketId?: string | null;
  recordedByUserId?: string | null;
  durationMinutes?: number | null;
  description?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  invoiceId?: string | null;
  billedAt?: string | null;
  createdAt?: string | null;
};

export type TicketNotificationPayload = {
  id: string;
  projectId: string;
  parentId?: string | null;
  milestoneId?: string | null;
  title?: string | null;
  status?: string | null;
  priority?: string | null;
  locked?: boolean | null;
  createdByUserId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type TicketCommentNotificationPayload = {
  id: string;
  ticketId: string;
  projectId: string;
  userId?: string | null;
  body: string;
  createdAt: string;
};

export type ProjectsEventType = Extract<
  BillingNotificationEventType,
  `project.${string}` | `milestone.${string}` | `time_entry.${string}` | `ticket.${string}` | `attachment.${string}`
>;
