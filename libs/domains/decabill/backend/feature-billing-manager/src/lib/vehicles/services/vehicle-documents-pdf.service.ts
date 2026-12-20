import * as fs from 'fs';
import * as path from 'path';

import { outputFormatter, type OutputFormatter } from '@forepath/shared/backend';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import type * as Handlebars from 'handlebars';
import { DataSource } from 'typeorm';

import { BILLING_MESSAGES, billingPdfHandlebars } from '../../i18n/billing-messages';
import {
  BillingDocumentBrandingConfigService,
  DEFAULT_DOCUMENT_BRANDING,
} from '../../services/billing-document-branding-config.service';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { BillingOutputLanguageService } from '../../services/billing-output-language.service';
import { InvoicePdfHtmlRendererService } from '../../services/invoice-pdf-html-renderer.service';
import { VehicleAttachmentOwner, VehicleTripStatus, VehicleTripType } from '../constants/vehicle.constants';
import { VehicleAccidentEntity } from '../entities/vehicle-accident.entity';
import { VehicleAttachmentEntity } from '../entities/vehicle-attachment.entity';
import { VehicleTripEntity } from '../entities/vehicle-trip.entity';
import { VehicleEntity } from '../entities/vehicle.entity';
import type { VehicleViewScope } from '../utils/vehicle-scope.util';

const EMBEDDABLE_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_EMBEDDED_PHOTOS = 12;
const MAX_EMBEDDED_BYTES = 15 * 1024 * 1024;
const templates = new Map<string, Handlebars.TemplateDelegate>();

function template(fileName: string): Handlebars.TemplateDelegate {
  const cached = templates.get(fileName);

  if (cached) {
    return cached;
  }

  const candidates = [
    path.join(__dirname, 'templates', fileName),
    path.join(__dirname, fileName),
    path.join(__dirname, '..', 'templates', fileName),
    path.join(__dirname, '..', '..', 'templates', fileName),
    path.resolve(process.cwd(), 'libs/domains/decabill/backend/feature-billing-manager/src/lib/templates', fileName),
  ];
  const file = candidates.find((candidate) => fs.existsSync(candidate));

  if (!file) {
    throw new Error(`PDF template not found (${fileName})`);
  }

  const compiled = billingPdfHandlebars.compile(fs.readFileSync(file, 'utf-8'));

  templates.set(fileName, compiled);

  return compiled;
}

/**
 * Logbook (per vehicle and year) and accident report PDFs, in the print style of the other documents. Both are internal
 * documents in the tenant default language (resolved per generation; they are not archived).
 */
@Injectable()
export class VehicleDocumentsPdfService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly htmlRenderer: InvoicePdfHtmlRendererService,
    private readonly issuerConfig: BillingIssuerConfigService,
    private readonly fileStorage: FileStorageService,
    private readonly outputLanguage: BillingOutputLanguageService,
    @Optional() private readonly brandingConfig?: BillingDocumentBrandingConfigService,
  ) {}

  async logbookPdf(
    scope: VehicleViewScope,
    vehicleId: string,
    year: number,
  ): Promise<{ content: Buffer; fileName: string; tenantId: string }> {
    const vehicle = await this.vehicle(scope, vehicleId);
    const lang = this.outputLanguage.defaultLanguage();
    const translate = BILLING_MESSAGES.forLanguage(lang);
    const format = outputFormatter(lang);
    const km = (value: number) => formatKm(format, value);
    const tz = timeZone();
    // The logbook year follows the local calendar of the books (BILLING_ACCOUNTING_TIMEZONE).
    const trips = await this.dataSource
      .getRepository(VehicleTripEntity)
      .createQueryBuilder('t')
      .where('t.vehicle_id = :vehicleId AND EXTRACT(YEAR FROM (t.started_at AT TIME ZONE :tz)) = :year', {
        vehicleId: vehicle.id,
        tz,
        year,
      })
      .orderBy('t.started_at', 'ASC')
      .addOrderBy('t.sequence', 'ASC')
      .getMany();
    const users = await this.userEmails(trips.map((t) => t.driverUserId));
    const active = trips.filter((t) => t.status !== VehicleTripStatus.VOIDED);
    const sum = (type?: VehicleTripType) =>
      active.filter((t) => !type || t.tripType === type).reduce((s, t) => s + (t.endOdometerKm - t.startOdometerKm), 0);
    const total = sum();
    const privateKm = sum(VehicleTripType.PRIVATE);
    const html = template('vehicle-logbook-pdf.template.html')({
      lang,
      title: translate('vehicle.logbook.title'),
      companyName: this.issuerConfig.getConfig().name,
      branding: this.branding(),
      year,
      vehicle: {
        licensePlate: vehicle.licensePlate,
        vehicleNumber: vehicle.vehicleNumber,
        vin: vehicle.vin ?? '—',
        description: [vehicle.make, vehicle.model, vehicle.variant].filter(Boolean).join(' ') || '—',
      },
      odometerRange:
        active.length > 0
          ? `${km(Math.min(...active.map((t) => t.startOdometerKm)))} – ${km(Math.max(...active.map((t) => t.endOdometerKm)))}`
          : '—',
      trips: trips.map((t) => ({
        sequence: t.sequence,
        corrected: t.revision > 1,
        voided: t.status === VehicleTripStatus.VOIDED,
        voidReason: t.voidReason ?? '',
        period: period(format, t.startedAt, t.endedAt, tz),
        odometer: `${km(t.startOdometerKm)} – ${km(t.endOdometerKm)}`,
        distance: km(t.endOdometerKm - t.startOdometerKm),
        type: TRIP_TYPE_KEYS[t.tripType] ? translate(TRIP_TYPE_KEYS[t.tripType]) : t.tripType,
        route:
          t.tripType === VehicleTripType.PRIVATE
            ? '—'
            : [t.startAddress, ...(t.waypoints ?? []).map((w) => w.address), t.endAddress, t.route]
                .filter(Boolean)
                .join(' → ') || '—',
        purpose:
          t.tripType === VehicleTripType.BUSINESS
            ? [t.purpose, t.businessPartner].filter(Boolean).join(' / ') || '—'
            : t.tripType === VehicleTripType.COMMUTE
              ? translate('vehicle.logbook.commutePurpose')
              : translate('vehicle.tripType.private'),
        driver: t.driverName || (t.driverUserId ? users.get(t.driverUserId) : null) || '—',
      })),
      totals: {
        business: km(sum(VehicleTripType.BUSINESS)),
        commute: km(sum(VehicleTripType.COMMUTE)),
        private: km(privateKm),
        privateShare: total > 0 ? format.percent((privateKm * 100) / total, 1) : '—',
        total: km(total),
      },
      generatedAt: `${format.dateTime(new Date(), tz)} (${tz})`,
    });
    const content = Buffer.from(await this.htmlRenderer.renderHtmlToPdf(html));

    return { content, fileName: `logbook-${safeName(vehicle.licensePlate)}-${year}.pdf`, tenantId: vehicle.tenantId };
  }

  async accidentReportPdf(
    scope: VehicleViewScope,
    accidentId: string,
  ): Promise<{ content: Buffer; fileName: string; tenantId: string }> {
    const accident = await this.dataSource.getRepository(VehicleAccidentEntity).findOne({ where: { id: accidentId } });

    if (!accident || (scope.tenantFilter !== null && accident.tenantId !== scope.tenantFilter)) {
      throw new NotFoundException('Accident not found');
    }

    const vehicle = await this.vehicle({ ...scope, tenantFilter: accident.tenantId }, accident.vehicleId);
    const users = await this.userEmails([accident.driverUserId]);
    const files = await this.dataSource.getRepository(VehicleAttachmentEntity).find({
      where: { ownerType: VehicleAttachmentOwner.ACCIDENT, ownerId: accident.id },
      order: { createdAt: 'ASC' },
    });
    const photos: Array<{ dataUri: string; caption: string }> = [];
    const otherFiles: string[] = [];
    let embedded = 0;

    for (const file of files) {
      const size = Number(file.byteSize);

      if (
        EMBEDDABLE_IMAGES.has(file.contentType) &&
        photos.length < MAX_EMBEDDED_PHOTOS &&
        embedded + size <= MAX_EMBEDDED_BYTES
      ) {
        try {
          const buffer = await this.fileStorage.readFile(FileStorageScope.vehicleDocuments, file.storageKey);

          photos.push({
            dataUri: `data:${file.contentType};base64,${buffer.toString('base64')}`,
            caption: file.caption || file.fileName,
          });
          embedded += size;
          continue;
        } catch {
          // Missing file: listed by name below.
        }
      }

      otherFiles.push(file.caption ? `${file.caption} (${file.fileName})` : file.fileName);
    }

    const lang = this.outputLanguage.defaultLanguage();
    const t = BILLING_MESSAGES.forLanguage(lang);
    const format = outputFormatter(lang);
    const tz = timeZone();
    const money = (value: string | null) => (value === null ? '—' : format.amount(value, accident.currency));
    const html = template('vehicle-accident-report-pdf.template.html')({
      lang,
      title: t('vehicle.accident.title'),
      companyName: this.issuerConfig.getConfig().name,
      branding: this.branding(),
      vehicle: {
        licensePlate: `${vehicle.licensePlate} (${[vehicle.make, vehicle.model].filter(Boolean).join(' ') || vehicle.vehicleNumber})`,
      },
      accident: {
        accidentNumber: accident.accidentNumber,
        occurredAt: `${format.dateTime(accident.occurredAt, tz)} (${tz})`,
        status: translateOr(t, `vehicle.accident.statusValue.${accident.status}`, accident.status.replace(/_/g, ' ')),
        fault: translateOr(t, `vehicle.accident.faultValue.${accident.fault}`, accident.fault),
        driver: accident.driverName || (accident.driverUserId ? users.get(accident.driverUserId) : null) || '—',
        location:
          accident.address ||
          (accident.lat !== null && accident.lon !== null ? `${accident.lat}, ${accident.lon}` : '—'),
        odometer: accident.odometerKm !== null ? formatKm(format, accident.odometerKm) : '—',
        drivable: accident.vehicleDrivable ? t('common.yes') : t('common.no'),
        description: accident.description,
        circumstances: accident.circumstances,
        conditions: accident.conditions || '—',
        injuries: accident.injuries ? accident.injuriesDescription || t('common.yes') : t('common.none'),
        police: accident.policeInvolved
          ? [accident.policeStation, accident.policeReportNumber].filter(Boolean).join(', ') || t('common.yes')
          : t('vehicle.accident.policeNotInvolved'),
        damageDescription: accident.damageDescription,
        insurer: accident.insurer || '—',
        claimNumber: accident.insuranceClaimNumber || '—',
        estimatedDamage: money(accident.estimatedDamage),
        repairCost: money(accident.repairCost),
        reimbursement: money(accident.insuranceReimbursement),
        deductible: money(accident.deductible),
      },
      parties: (accident.otherParties ?? []).map((p) => ({
        contact: [p.name, p.address, p.phone, p.email].filter(Boolean).join(', ') || '—',
        vehicle: [p.licensePlate, p.vehicle].filter(Boolean).join(', ') || '—',
        insurance: [p.insurer, p.policyNumber, p.greenCardNumber].filter(Boolean).join(', ') || '—',
        damage: p.damage || '—',
      })),
      witnesses: (accident.witnesses ?? []).map((w) => [w.name, w.address, w.phone].filter(Boolean).join(', ')),
      photos,
      otherFiles,
      otherFilesLabel: otherFiles.join(', '),
      generatedAt: `${format.dateTime(new Date(), tz)} (${tz})`,
    });
    const content = Buffer.from(await this.htmlRenderer.renderHtmlToPdf(html));

    return { content, fileName: `accident-${accident.accidentNumber}.pdf`, tenantId: accident.tenantId };
  }

  private async vehicle(scope: VehicleViewScope, id: string): Promise<VehicleEntity> {
    const vehicle = await this.dataSource.getRepository(VehicleEntity).findOne({ where: { id } });

    if (!vehicle || (scope.tenantFilter !== null && vehicle.tenantId !== scope.tenantFilter)) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  /** Driver accounts by id: the employee profile's name (staff), otherwise the login email. */
  private async userEmails(ids: Array<string | null>): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];

    if (unique.length === 0) {
      return new Map();
    }

    const rows: Array<{ id: string; email: string; employee_name: string | null }> = await this.dataSource.query(
      `SELECT u.id, u.email, NULLIF(TRIM(CONCAT_WS(' ', ep.first_name, ep.last_name)), '') AS employee_name
         FROM users u
         LEFT JOIN billing_employee_profiles ep ON ep.user_id = u.id AND ep.tenant_id = u.tenant_id
        WHERE u.id = ANY($1::uuid[])`,
      [unique],
    );

    return new Map(rows.map((row) => [row.id, row.employee_name || row.email]));
  }

  private branding() {
    return this.brandingConfig?.getBranding() ?? DEFAULT_DOCUMENT_BRANDING;
  }
}

const TRIP_TYPE_KEYS: Record<string, string> = {
  business: 'vehicle.tripType.business',
  private: 'vehicle.tripType.private',
  commute: 'vehicle.tripType.commute',
};

/** Translation of a key derived from stored data (enum values); unknown values print as given. */
function translateOr(translate: (key: string) => string, key: string, fallback: string): string {
  return BILLING_MESSAGES.has(key) ? translate(key) : fallback;
}

function formatKm(format: OutputFormatter, value: number): string {
  return `${format.number(value)} km`;
}

/** Time zone of the books (logbook dates are local dates). */
function timeZone(): string {
  const tz = process.env.BILLING_ACCOUNTING_TIMEZONE?.trim() || 'Europe/Berlin';

  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });

    return tz;
  } catch {
    return 'UTC';
  }
}

function period(format: OutputFormatter, from: Date, to: Date, tz: string): string {
  const fromDay = format.date(from, tz);

  return fromDay === format.date(to, tz)
    ? `${fromDay} ${format.time(from, tz)}–${format.time(to, tz)}`
    : `${format.dateTime(from, tz)} – ${format.dateTime(to, tz)}`;
}

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'vehicle';
}
