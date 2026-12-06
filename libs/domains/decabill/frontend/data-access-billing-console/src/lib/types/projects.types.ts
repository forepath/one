import type { ListParams, ManualInvoiceLineItemDto } from './billing.types';

export type ProjectStatus = 'active' | 'archived';
/** `hourly`: hours × rate; `capped`: hours × rate up to `priceLimitNet`; `fixed`: `priceLimitNet` is the fixed price. */
export type ProjectPricingModel = 'hourly' | 'capped' | 'fixed';
export type ProjectTicketStatus = 'draft' | 'todo' | 'in_progress' | 'prototype' | 'done' | 'closed';
export type ProjectTicketPriority = 'low' | 'medium' | 'high' | 'critical';

export interface ProjectResponse {
  id: string;
  userId: string;
  name: string;
  description?: string | null;
  status: ProjectStatus;
  hourlyRateNet: number;
  pricingModel: ProjectPricingModel;
  /** Maximum price (`capped`) or fixed price (`fixed`), net; null for `hourly`. */
  priceLimitNet: number | null;
  targetHours?: number | null;
  /** Billable travel: net price per kilometre (`null` = distance is not charged). */
  travelPricePerKmNet?: number | null;
  /** Billable travel: net price per hour driven (`null` = driving time is not charged). */
  travelPricePerHourNet?: number | null;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectListItem extends ProjectResponse {
  unbilledMinutes: number;
  openBillableAmountNet: number;
  /** Unbilled billable trips; null when the project charges no travel. */
  unbilledTravelKm?: number | null;
  unbilledTravelMinutes?: number | null;
}

export interface PaginatedProjectsResponse {
  items: ProjectListItem[];
  total: number;
  limit: number;
  offset: number;
}

/** Catalog counts for the current user (independent of list pagination / search). */
export interface ProjectsCatalogSummaryResponse {
  total: number;
  active: number;
}

export interface AdminProjectListItem extends ProjectListItem {
  userEmail?: string;
  /** Billing-profile name (company, else first + last name); shown instead of the email in admin lists. */
  customerName?: string;
}

export interface PaginatedAdminProjectsResponse {
  items: AdminProjectListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ProjectSummaryResponse {
  projectId: string;
  totalTrackedMinutes: number;
  unbilledMinutes: number;
  openBillableAmountNet: number;
  billedAmountNet: number;
  /** Amount still billable under the maximum / fixed price; null for hourly projects. */
  remainingPriceNet: number | null;
  openTicketCount: number;
  doneTicketCount: number;
  milestoneCount: number;
  openMilestoneCount: number;
  totalTravelKm?: number;
  totalTravelMinutes?: number;
  unbilledTravelKm?: number;
  unbilledTravelMinutes?: number;
  unbilledTripCount?: number;
  /** Unbilled travel at the project's travel prices (also included in `openBillableAmountNet`). */
  openTravelAmountNet?: number;
  billedTravelAmountNet?: number;
}

export interface AdminProjectDetailResponse extends AdminProjectListItem {
  summary?: ProjectSummaryResponse;
}

export interface CreateAdminProjectDto {
  userId: string;
  name: string;
  description?: string;
  status?: ProjectStatus;
  hourlyRateNet: number;
  pricingModel?: ProjectPricingModel;
  priceLimitNet?: number | null;
  targetHours?: number | null;
  /** Locked after travel was billed. */
  travelPricePerKmNet?: number | null;
  travelPricePerHourNet?: number | null;
  currency?: string;
}

export interface UpdateAdminProjectDto {
  userId?: string;
  name?: string;
  description?: string;
  status?: ProjectStatus;
  hourlyRateNet?: number;
  pricingModel?: ProjectPricingModel;
  priceLimitNet?: number | null;
  targetHours?: number | null;
  /** Locked after travel was billed. */
  travelPricePerKmNet?: number | null;
  travelPricePerHourNet?: number | null;
  currency?: string;
}

export interface BillProjectTimeResponse {
  /** Null when the maximum / fixed price was already exhausted (entries covered without an invoice). */
  invoiceId: string | null;
  invoiceNumber?: string;
  billedMinutes: number;
  amountNet: number;
  billedTripCount?: number;
  travelKm?: number;
  travelMinutes?: number;
  travelAmountNet?: number;
}

export interface BillProjectTimeDto {
  from: string;
  to: string;
  subscriptionId?: string;
  /** Fixed-price projects only: instalment to bill (defaults to the remaining fixed price). */
  amountNet?: number;
  lineItems?: ManualInvoiceLineItemDto[];
  /** Optional document note printed on the project invoice. */
  note?: string | null;
  /** Email the invoice (with effort report) right away (server default `true`). */
  notifyCustomer?: boolean;
  /** Bill the unbilled time entries of the range (server default `true`). */
  includeTime?: boolean;
  /** Bill the unbilled business trips of the range at the project's travel prices (server default `true`). */
  includeTravel?: boolean;
}

export interface ProjectEffortReportRequestDto {
  from: string;
  to: string;
  unbilledOnly?: boolean;
}

export interface ProjectUnbilledTimeBoundsResponse {
  from?: string | null;
  to?: string | null;
  entryCount: number;
  /** Unbilled billable trips (only when the project has a travel price); `from` / `to` cover them too. */
  tripCount?: number;
}

/** Business trip of a project (customer view: no driver, no GPS track). */
export interface ProjectTripResponse {
  id: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  distanceKm: number;
  startAddress: string | null;
  endAddress: string | null;
  purpose: string | null;
  licensePlate: string | null;
  billedAt: string | null;
  invoiceId: string | null;
}

/** Business trip of a project in the admin logbook (subset of the admin vehicle trip response). */
export interface AdminProjectTripResponse extends ProjectTripResponse {
  vehicleId: string;
  sequence: number;
  status: string;
  driverName: string | null;
  billable: boolean;
  invoiceNumber: string | null;
  billedAmountNet: number | null;
}

export interface PaginatedProjectTripsResponse<T extends ProjectTripResponse = ProjectTripResponse> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminProjectsListParams extends ListParams {
  search?: string;
  userId?: string;
}

export interface ProjectTicketTasksDto {
  open: number;
  done: number;
  children: { open: number; done: number };
}

export const EMPTY_PROJECT_TICKET_TASKS: ProjectTicketTasksDto = {
  open: 0,
  done: 0,
  children: { open: 0, done: 0 },
};

export interface ProjectTicketSubtaskCountsDto {
  open: number;
  done: number;
}

export interface ProjectTicketResponse {
  id: string;
  projectId: string;
  parentId?: string | null;
  milestoneId?: string | null;
  title: string;
  content?: string | null;
  status: ProjectTicketStatus;
  priority: ProjectTicketPriority;
  shas: { short: string; long: string };
  tasks: ProjectTicketTasksDto;
  createdByUserId?: string | null;
  createdByEmail?: string;
  locked: boolean;
  attachments?: ProjectTicketAttachmentResponse[];
  createdAt: string;
  updatedAt: string;
  children?: ProjectTicketResponse[];
  subtaskCounts?: ProjectTicketSubtaskCountsDto;
}

export interface ProjectTicketAttachmentResponse {
  id: string;
  ticketId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  downloadUrl: string;
  createdByUserId?: string | null;
  createdAt: string;
}

export interface CreateProjectTicketDto {
  parentId?: string;
  milestoneId?: string;
  title: string;
  content?: string;
  priority?: ProjectTicketPriority;
  status?: ProjectTicketStatus;
}

export interface UpdateProjectTicketDto {
  parentId?: string | null;
  milestoneId?: string | null;
  title?: string;
  content?: string | null;
  priority?: ProjectTicketPriority;
  status?: ProjectTicketStatus;
  locked?: boolean;
}

export interface ProjectTicketCommentResponse {
  id: string;
  ticketId: string;
  userId: string;
  /** Only for admins / managers and the author themself. */
  userEmail?: string;
  /** Author is an admin or manager (shown as support when the email is hidden). */
  authorIsStaff?: boolean;
  body: string;
  createdAt: string;
}

export interface CreateProjectTicketCommentDto {
  body: string;
}

export interface ProjectTicketActivityResponse {
  id: string;
  ticketId: string;
  occurredAt: string;
  actorType: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actionType: string;
  payload: Record<string, unknown>;
}

export interface ListProjectTicketsParams {
  projectId: string;
  status?: ProjectTicketStatus;
  parentId?: string | null;
  search?: string;
  limit?: number;
}

export interface ListProjectMilestonesParams {
  search?: string;
  limit?: number;
}

export interface ProjectMilestoneResponse {
  id: string;
  projectId: string;
  name: string;
  description?: string | null;
  targetDate?: string | null;
  sortOrder: number;
  lockedAt?: string | null;
  progressPercent: number;
  openTicketCount: number;
  doneTicketCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectMilestoneDto {
  name: string;
  description?: string;
  targetDate?: string;
  sortOrder?: number;
}

export interface UpdateProjectMilestoneDto {
  name?: string;
  description?: string;
  targetDate?: string | null;
  sortOrder?: number;
}

export interface ProjectTimeEntryResponse {
  id: string;
  projectId: string;
  ticketId?: string | null;
  recordedByUserId: string;
  durationMinutes: number;
  description?: string | null;
  startedAt: string;
  endedAt: string;
  /** @deprecated Use startedAt */
  recordedAt: string;
  invoiceId?: string | null;
  billedAt?: string | null;
  createdAt: string;
}

export interface PaginatedProjectTimeEntriesResponse {
  items: ProjectTimeEntryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateProjectTimeEntryDto {
  ticketId?: string;
  description?: string;
  startedAt: string;
  endedAt: string;
}

export interface UpdateProjectTimeEntryDto {
  ticketId?: string | null;
  description?: string | null;
  startedAt?: string;
  endedAt?: string;
}
