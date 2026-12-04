import { BadRequestException, Injectable } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import type { ProjectEffortReportRequestDto } from '../dto/project.dto';
import type { ProjectTimeEntryEntity } from '../entities/project-time-entry.entity';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectTicketsRepository } from '../repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from '../repositories/project-time-entries.repository';
import { ProjectsRepository, type ProjectTravelTripRow } from '../repositories/projects.repository';
import { resolveProjectBillTimeRange } from '../utils/project-bill-time-range.utils';
import {
  formatProjectEffortReportDuration,
  formatProjectEffortReportPeriod,
  formatProjectEffortReportRange,
} from '../utils/project-effort-report-format.util';

import type {
  ProjectEffortReportEntryView,
  ProjectEffortReportViewModel,
} from './project-effort-report-pdf-view.model';
import { ProjectEffortReportPdfService } from './project-effort-report-pdf.service';

@Injectable()
export class ProjectEffortReportService {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly timeEntriesRepository: ProjectTimeEntriesRepository,
    private readonly ticketsRepository: ProjectTicketsRepository,
    private readonly effortReportPdfService: ProjectEffortReportPdfService,
    private readonly billingIssuerConfig: BillingIssuerConfigService,
  ) {}

  async generateLivePdf(projectId: string, dto: ProjectEffortReportRequestDto): Promise<Buffer> {
    const project = await this.projectsRepository.findByIdOrThrow(projectId);
    const { from, to } = resolveProjectBillTimeRange(new Date(dto.from), new Date(dto.to));
    const entries = await this.timeEntriesRepository.findByProjectInRange(projectId, from, to, {
      unbilledOnly: dto.unbilledOnly === true,
    });
    const trips =
      typeof this.projectsRepository.findTripsInRange === 'function'
        ? await this.projectsRepository.findTripsInRange(projectId, from, to, dto.unbilledOnly === true)
        : [];
    const viewModel = await this.buildViewModel(project, entries, from, to, undefined, trips);

    return Buffer.from(await this.effortReportPdfService.renderPdf(viewModel));
  }

  async generateAndStoreForBilling(
    invoice: InvoiceEntity,
    project: ProjectEntity,
    entries: ProjectTimeEntryEntity[],
    from: Date,
    to: Date,
    trips: ProjectTravelTripRow[] = [],
  ): Promise<string> {
    const viewModel = await this.buildViewModel(project, entries, from, to, invoice.invoiceNumber ?? undefined, trips);

    return await this.effortReportPdfService.generateAndStore(invoice, viewModel);
  }

  async getPdfBufferForInvoice(invoice: InvoiceEntity): Promise<Buffer> {
    if (!invoice.projectId) {
      throw new BadRequestException('Effort report is only available for project invoices');
    }

    if (invoice.effortReportStorageKey && process.env.BILLING_SKIP_FILE_CACHE !== 'true') {
      try {
        return await this.effortReportPdfService.readPdf(invoice.effortReportStorageKey);
      } catch {
        // Stored file missing — regenerate below.
      }
    }

    const project = await this.projectsRepository.findByIdOrThrow(invoice.projectId);
    const viewModel = await this.buildViewModelForInvoice(invoice, project);
    const pdfBytes = await this.effortReportPdfService.renderPdf(viewModel);

    if (invoice.effortReportStorageKey) {
      await this.effortReportPdfService.generateAndStore(invoice, viewModel);
    }

    return Buffer.from(pdfBytes);
  }

  async buildViewModelForInvoice(
    invoice: InvoiceEntity,
    project: ProjectEntity,
  ): Promise<ProjectEffortReportViewModel> {
    const entries = await this.timeEntriesRepository.findByInvoiceId(invoice.id);
    const trips =
      typeof this.projectsRepository.findTripsByInvoiceId === 'function'
        ? await this.projectsRepository.findTripsByInvoiceId(invoice.id)
        : [];

    if (entries.length === 0 && trips.length === 0) {
      throw new BadRequestException('No billed time entries linked to this invoice');
    }

    const periods = [
      ...entries.map((entry) => [entry.startedAt, entry.endedAt] as const),
      ...trips.map((trip) => [trip.startedAt, trip.endedAt] as const),
    ];
    const from = periods.reduce((min, [start]) => (start < min ? start : min), periods[0][0]);
    const to = periods.reduce((max, [, end]) => (end > max ? end : max), periods[0][1]);

    return await this.buildViewModel(project, entries, from, to, invoice.invoiceNumber ?? undefined, trips);
  }

  private async buildViewModel(
    project: ProjectEntity,
    entries: ProjectTimeEntryEntity[],
    from: Date,
    to: Date,
    invoiceNumber?: string,
    trips: ProjectTravelTripRow[] = [],
  ): Promise<ProjectEffortReportViewModel> {
    const ticketTitles = await this.ticketsRepository.findTitlesByIds(
      entries.map((entry) => entry.ticketId).filter((ticketId): ticketId is string => Boolean(ticketId)),
    );
    const totalMinutes = entries.reduce((sum, entry) => sum + entry.durationMinutes, 0);
    const travelKm = trips.reduce((sum, trip) => sum + trip.distanceKm, 0);
    const travelMinutes = trips.reduce((sum, trip) => sum + trip.durationMinutes, 0);

    return {
      // With travel the report documents the whole effort (work and travel).
      title: trips.length > 0 ? 'Effort report' : 'Work report',
      companyName: this.billingIssuerConfig.getConfig().name,
      projectName: project.name,
      rangeLabel: formatProjectEffortReportRange(from, to),
      invoiceNumber,
      entries: entries.map((entry) => this.mapEntry(entry, ticketTitles)),
      totalDuration: formatProjectEffortReportDuration(totalMinutes),
      trips: trips.map((trip) => ({
        period: formatProjectEffortReportPeriod(trip.startedAt, trip.endedAt),
        vehicle: trip.licensePlate ?? '—',
        route: [trip.startAddress, trip.endAddress].filter(Boolean).join(' → ') || '—',
        purpose: [trip.purpose, trip.businessPartner].filter(Boolean).join(' / ') || '—',
        distance: `${trip.distanceKm.toLocaleString('en-US')} km`,
        duration: formatProjectEffortReportDuration(trip.durationMinutes),
        billingStatus: trip.billedAt ? 'Billed' : 'Unbilled',
      })),
      totalTravelDistance: `${travelKm.toLocaleString('en-US')} km`,
      totalTravelDuration: formatProjectEffortReportDuration(travelMinutes),
    };
  }

  private mapEntry(entry: ProjectTimeEntryEntity, ticketTitles: Map<string, string>): ProjectEffortReportEntryView {
    const description = entry.description?.trim();

    return {
      period: formatProjectEffortReportPeriod(entry.startedAt, entry.endedAt),
      duration: formatProjectEffortReportDuration(entry.durationMinutes),
      description: description || '—',
      ticket: entry.ticketId ? (ticketTitles.get(entry.ticketId) ?? '—') : '—',
      billingStatus: entry.billedAt ? 'Billed' : 'Unbilled',
    };
  }
}
