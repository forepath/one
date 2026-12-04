import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';

import type { SpoolJobEntity } from '../../spooler/entities/spool-job.entity';
import { SpoolExportArchiveService } from '../../spooler/handlers/download.spool-handlers';
import {
  SpoolPermanentError,
  type SpoolKindHandler,
  type SpoolRunResult,
} from '../../spooler/spool-kind-handler.interface';
import { SpoolJobKind } from '../../spooler/spooler.constants';
import type { VehicleViewScope } from '../utils/vehicle-scope.util';

import { VehicleAccidentsService } from './vehicle-accidents.service';
import { VehicleDocumentsPdfService } from './vehicle-documents-pdf.service';

const PDF = 'application/pdf';

/** Tenant scope stored with the job when it was created (validated against TENANTS_ALLOW_GLOBAL_VIEWS then). */
function storedScope(job: SpoolJobEntity): VehicleViewScope {
  const filter = job.payload['tenantFilter'];

  if (filter !== null && (typeof filter !== 'string' || filter.length === 0 || filter.length > 64)) {
    throw new SpoolPermanentError('Invalid printout job input');
  }

  return { tenantFilter: filter as string | null, requestTenantId: job.tenantId, global: filter === null };
}

function uuidOf(job: SpoolJobEntity, key: string): string {
  const value = job.payload[key];

  if (typeof value !== 'string' || !isUUID(value, '4')) {
    throw new SpoolPermanentError('Invalid printout job input');
  }

  return value;
}

/**
 * `print.vehicle_logbook`: yearly logbook PDF of a vehicle, archived in the file explorer (`vehicles/reports`) under
 * the vehicle's tenant.
 */
@Injectable()
export class VehicleLogbookSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.VEHICLE_LOGBOOK;

  constructor(
    private readonly documents: VehicleDocumentsPdfService,
    private readonly archive: SpoolExportArchiveService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const vehicleId = uuidOf(job, 'vehicleId');
    const year = Number(job.payload['year']);

    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new SpoolPermanentError('Invalid printout job input');
    }

    const { content, fileName, tenantId } = await this.documents.logbookPdf(storedScope(job), vehicleId, year);
    const output = { content, fileName, contentType: PDF };
    const archived = await this.archive.archive(FileStorageScope.vehicleReports, tenantId, output);

    return {
      output,
      payload: { archivedStoredFileId: archived.storedFileId, archivedStorageKey: archived.storageKey },
    };
  }
}

/** `print.vehicle_accident_report`: accident report PDF with its photos, archived like the logbook. */
@Injectable()
export class VehicleAccidentReportSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.VEHICLE_ACCIDENT_REPORT;

  constructor(
    private readonly documents: VehicleDocumentsPdfService,
    private readonly archive: SpoolExportArchiveService,
  ) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const { content, fileName, tenantId } = await this.documents.accidentReportPdf(
      storedScope(job),
      uuidOf(job, 'accidentId'),
    );
    const output = { content, fileName, contentType: PDF };
    const archived = await this.archive.archive(FileStorageScope.vehicleReports, tenantId, output);

    return {
      output,
      payload: { archivedStoredFileId: archived.storedFileId, archivedStorageKey: archived.storageKey },
    };
  }
}

/** `print.vehicle_attachment`: a stored photo / document (already in the file explorer under `vehicles/documents`). */
@Injectable()
export class VehicleAttachmentSpoolHandler implements SpoolKindHandler {
  readonly kind = SpoolJobKind.VEHICLE_ATTACHMENT;

  constructor(private readonly accidents: VehicleAccidentsService) {}

  async run(job: SpoolJobEntity): Promise<SpoolRunResult> {
    const { meta, buffer } = await this.accidents.download(storedScope(job), uuidOf(job, 'attachmentId'));

    return { output: { content: buffer, fileName: meta.fileName, contentType: meta.contentType } };
  }
}

export const VEHICLE_SPOOL_HANDLERS = [
  VehicleLogbookSpoolHandler,
  VehicleAccidentReportSpoolHandler,
  VehicleAttachmentSpoolHandler,
] as const;
