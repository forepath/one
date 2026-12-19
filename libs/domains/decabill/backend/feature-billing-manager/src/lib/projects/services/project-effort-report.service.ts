import { normalizeOutputLanguage, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import type { ProjectEffortReportRequestDto } from '../dto/project.dto';
import type { ProjectTimeEntryEntity } from '../entities/project-time-entry.entity';
import type { ProjectEntity } from '../entities/project.entity';
import { ProjectTicketsRepository } from '../repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from '../repositories/project-time-entries.repository';
import { ProjectsRepository, type ProjectTravelTripRow } from '../repositories/projects.repository';
import { resolveProjectBillTimeRange } from '../utils/project-bill-time-range.utils';
import {
  formatProjectEffortReportDistance,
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
    @Optional() private readonly outputLanguage?: BillingOutputLanguageService,
  ) {}

  /** Live reports: the language of the project's customer (no profile language: tenant default). */
  private async languageOfProject(project: ProjectEntity): Promise<OutputLanguage> {
    return (await this.outputLanguage?.forCustomer(project.userId)) ?? 'en';
  }

  /** Billed reports belong to their invoice: its frozen language, else the project's customer language. */
  private async languageOfInvoice(invoice: InvoiceEntity, project: ProjectEntity): Promise<OutputLanguage> {
    return normalizeOutputLanguage(invoice.language) ?? (await this.languageOfProject(project));
  }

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
    const viewModel = await this.buildViewModel(
      project,
      entries,
      from,
      to,
      undefined,
      trips,
      await this.languageOfProject(project),
    );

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
    const viewModel = await this.buildViewModel(
      project,
      entries,
      from,
      to,
      invoice.invoiceNumber ?? undefined,
      trips,
      await this.languageOfInvoice(invoice, project),
    );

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

    return await this.buildViewModel(
      project,
      entries,
      from,
      to,
      invoice.invoiceNumber ?? undefined,
      trips,
      await this.languageOfInvoice(invoice, project),
    );
  }

  private async buildViewModel(
    project: ProjectEntity,
    entries: ProjectTimeEntryEntity[],
    from: Date,
    to: Date,
    invoiceNumber?: string,
    trips: ProjectTravelTripRow[] = [],
    language: OutputLanguage = 'en',
  ): Promise<ProjectEffortReportViewModel> {
    const t = BILLING_MESSAGES.forLanguage(language);
    const ticketTitles = await this.ticketsRepository.findTitlesByIds(
      entries.map((entry) => entry.ticketId).filter((ticketId): ticketId is string => Boolean(ticketId)),
    );
    const totalMinutes = entries.reduce((sum, entry) => sum + entry.durationMinutes, 0);
    const travelKm = trips.reduce((sum, trip) => sum + trip.distanceKm, 0);
    const travelMinutes = trips.reduce((sum, trip) => sum + trip.durationMinutes, 0);

    return {
      lang: language,
      // With travel the report documents the whole effort (work and travel).
      title: t(trips.length > 0 ? 'effortReport.title.effort' : 'effortReport.title.work'),
      companyName: this.billingIssuerConfig.getConfig().name,
      projectName: project.name,
      rangeLabel: formatProjectEffortReportRange(from, to, language),
      invoiceNumber,
      entries: entries.map((entry) => this.mapEntry(entry, ticketTitles, language)),
      totalDuration: formatProjectEffortReportDuration(totalMinutes, language),
      trips: trips.map((trip) => ({
        period: formatProjectEffortReportPeriod(trip.startedAt, trip.endedAt, language),
        vehicle: trip.licensePlate ?? '—',
        route: [trip.startAddress, trip.endAddress].filter(Boolean).join(' → ') || '—',
        purpose: [trip.purpose, trip.businessPartner].filter(Boolean).join(' / ') || '—',
        distance: formatProjectEffortReportDistance(trip.distanceKm, language),
        duration: formatProjectEffortReportDuration(trip.durationMinutes, language),
        billingStatus: t(trip.billedAt ? 'effortReport.billed' : 'effortReport.unbilled'),
      })),
      totalTravelDistance: formatProjectEffortReportDistance(travelKm, language),
      totalTravelDuration: formatProjectEffortReportDuration(travelMinutes, language),
    };
  }

  private mapEntry(
    entry: ProjectTimeEntryEntity,
    ticketTitles: Map<string, string>,
    language: OutputLanguage,
  ): ProjectEffortReportEntryView {
    const description = entry.description?.trim();

    return {
      period: formatProjectEffortReportPeriod(entry.startedAt, entry.endedAt, language),
      duration: formatProjectEffortReportDuration(entry.durationMinutes, language),
      description: description || '—',
      ticket: entry.ticketId ? (ticketTitles.get(entry.ticketId) ?? '—') : '—',
      billingStatus: BILLING_MESSAGES.translate(
        language,
        entry.billedAt ? 'effortReport.billed' : 'effortReport.unbilled',
      ),
    };
  }
}
