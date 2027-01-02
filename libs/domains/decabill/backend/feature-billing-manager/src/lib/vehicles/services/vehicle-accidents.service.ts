import { randomUUID } from 'crypto';

import { FILES_API, type FilesApi } from '@decabill/files-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { InventoryNumberSequencesRepository } from '../../inventory/repositories/inventory-number-sequences.repository';
import { toVehicleAccidentWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { toVehicleAttachmentWebhookPayload } from '../../notifications/vehicles/vehicles-event-payloads';
import { VehiclesEventsService } from '../../notifications/vehicles/vehicles-events.service';
import {
  VEHICLE_ATTACHMENT_DEFAULT_MAX_BYTES,
  VEHICLE_ATTACHMENT_MIME_TYPES,
  VehicleAccidentStatus,
  VehicleAttachmentOwner,
} from '../constants/vehicle.constants';
import type {
  CreateVehicleAccidentDto,
  PaginatedVehicleResponseDto,
  UpdateVehicleAccidentDto,
  VehicleAccidentFieldsDto,
  VehicleAccidentListQueryDto,
  VehicleAccidentResponseDto,
  VehicleAttachmentResponseDto,
} from '../dto/vehicle.dto';
import { VehicleAccidentEntity } from '../entities/vehicle-accident.entity';
import { VehicleAttachmentEntity } from '../entities/vehicle-attachment.entity';
import { roundCoordinate } from '../utils/geo.util';
import {
  likeTerm,
  publishVehicleEvent,
  roundMoney,
  toNumberOrNull,
  type VehicleViewScope,
} from '../utils/vehicle-scope.util';

import { VehiclesService } from './vehicles.service';

export interface UploadedVehicleFile {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer?: Buffer;
}

/** Owner tables of attachments (tenant + existence check). */
const OWNER_TABLES: Record<VehicleAttachmentOwner, string> = {
  [VehicleAttachmentOwner.VEHICLE]: 'billing_vehicles',
  [VehicleAttachmentOwner.ACCIDENT]: 'billing_vehicle_accidents',
  [VehicleAttachmentOwner.FUEL_ENTRY]: 'billing_vehicle_fuel_entries',
  [VehicleAttachmentOwner.MAINTENANCE_RECORD]: 'billing_vehicle_maintenance_records',
};
const MAX_ATTACHMENTS_PER_OWNER = 100;
/** Photo types browsers render (HEIC / HEIF are downloaded instead). */
const PREVIEWABLE_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Accident management (report, parties, police, insurance claim, costs) and the photos / documents of vehicles,
 * accidents, fuel receipts and maintenance records.
 */
@Injectable()
export class VehicleAccidentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly vehicles: VehiclesService,
    private readonly numberSequences: InventoryNumberSequencesRepository,
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly storedFileRegistry: FilesApi,
    @Optional() private readonly publisher?: VehiclesEventsService,
  ) {}

  // ── Accidents ──────────────────────────────────────────────────────────────

  async list(
    scope: VehicleViewScope,
    query: VehicleAccidentListQueryDto,
  ): Promise<PaginatedVehicleResponseDto<VehicleAccidentResponseDto>> {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const qb = this.dataSource.getRepository(VehicleAccidentEntity).createQueryBuilder('a');

    if (scope.tenantFilter !== null) {
      qb.where('a.tenant_id = :tenantId', { tenantId: scope.tenantFilter });
    }

    if (query.vehicleId) {
      qb.andWhere('a.vehicle_id = :vehicleId', { vehicleId: query.vehicleId });
    }

    if (query.driverUserId) {
      qb.andWhere('a.driver_user_id = :driverUserId', { driverUserId: query.driverUserId });
    }

    if (query.accidentStatus) {
      qb.andWhere('a.status = :status', { status: query.accidentStatus });
    }

    if (query.openOnly === 'true') {
      qb.andWhere(`a.status <> 'closed'`);
    }

    if (query.search?.trim()) {
      qb.andWhere(
        `(a.accident_number ILIKE :term OR a.description ILIKE :term OR a.address ILIKE :term
          OR a.insurance_claim_number ILIKE :term OR a.police_report_number ILIKE :term OR a.driver_name ILIKE :term
          OR EXISTS (SELECT 1 FROM billing_vehicles sv WHERE sv.id = a.vehicle_id AND sv.license_plate ILIKE :term))`,
        { term: likeTerm(query.search) },
      );
    }

    const [rows, total] = await qb.orderBy('a.occurred_at', 'DESC').skip(offset).take(limit).getManyAndCount();

    return { items: await this.mapMany(rows), total, limit, offset };
  }

  async get(scope: VehicleViewScope, id: string): Promise<VehicleAccidentResponseDto> {
    return (await this.mapMany([await this.findInScope(scope, id)]))[0];
  }

  async findInScope(scope: VehicleViewScope, id: string): Promise<VehicleAccidentEntity> {
    const accident = await this.dataSource.getRepository(VehicleAccidentEntity).findOne({ where: { id } });

    if (!accident || (scope.tenantFilter !== null && accident.tenantId !== scope.tenantFilter)) {
      throw new NotFoundException('Accident not found');
    }

    return accident;
  }

  async create(
    tenantId: string,
    userId: string | null,
    dto: CreateVehicleAccidentDto,
  ): Promise<VehicleAccidentResponseDto> {
    const vehicle = await this.vehicles.findForTenant(tenantId, dto.vehicleId);
    const occurredAt = new Date(dto.occurredAt);

    if (occurredAt.getTime() > Date.now() + 15 * 60_000) {
      throw new BadRequestException('Accidents cannot be dated in the future');
    }

    await this.validateRefs(tenantId, vehicle.id, dto);

    const accident = await this.dataSource.transaction(async (manager) => {
      const { number, numberScope } = await this.numberSequences.nextDocumentNumber(
        'ACC',
        occurredAt.getUTCFullYear(),
        manager,
      );
      const entity = manager.getRepository(VehicleAccidentEntity).create({
        tenantId,
        vehicleId: vehicle.id,
        accidentNumber: number,
        numberScope,
        occurredAt,
        description: dto.description,
        status: dto.status ?? VehicleAccidentStatus.REPORTED,
        currency: normalizeCurrency(dto.currency ?? vehicle.currency),
        createdByUserId: userId,
        otherParties: [],
        witnesses: [],
        ...this.fields(dto),
      });

      if (entity.status === VehicleAccidentStatus.CLOSED) {
        entity.closedAt = new Date();
      }

      const saved = await manager.getRepository(VehicleAccidentEntity).save(entity);

      await this.vehicles.recordOdometer(manager, vehicle.id, saved.odometerKm, occurredAt);

      return saved;
    });
    const response = (await this.mapMany([accident]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.accident.created', {
      accident: toVehicleAccidentWebhookPayload(response),
    });

    return response;
  }

  async update(tenantId: string, id: string, dto: UpdateVehicleAccidentDto): Promise<VehicleAccidentResponseDto> {
    const accident = await this.dataSource.transaction(async (manager) => {
      const current = await this.lockAccident(manager, tenantId, id);
      const vehicleId = dto.vehicleId ?? current.vehicleId;

      if (dto.vehicleId) {
        await this.vehicles.findForTenant(tenantId, dto.vehicleId, manager);
      }

      await this.validateRefs(tenantId, vehicleId, dto);

      const previousStatus = current.status;

      Object.assign(current, this.fields(dto));

      if (dto.vehicleId) {
        current.vehicleId = dto.vehicleId;
      }

      if (dto.occurredAt) {
        current.occurredAt = new Date(dto.occurredAt);
      }

      if (dto.description !== undefined) {
        current.description = dto.description;
      }

      if (dto.status) {
        current.status = dto.status;
        current.closedAt = dto.status === VehicleAccidentStatus.CLOSED ? (current.closedAt ?? new Date()) : null;
      }

      if (dto.currency) {
        current.currency = normalizeCurrency(dto.currency);
      }

      const saved = await manager.getRepository(VehicleAccidentEntity).save(current);

      return { saved, statusChanged: previousStatus !== saved.status };
    });
    const response = (await this.mapMany([accident.saved]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.accident.updated', {
      accident: toVehicleAccidentWebhookPayload(response),
      statusChanged: accident.statusChanged,
    });

    return response;
  }

  /** Only accidents without attachments can be deleted (evidence stays; close the record instead). */
  async delete(tenantId: string, id: string): Promise<void> {
    const accident = await this.findInScope({ tenantFilter: tenantId, requestTenantId: tenantId, global: false }, id);
    const [{ count }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM billing_vehicle_attachments WHERE owner_type = 'accident' AND owner_id = $1`,
      [id],
    );

    if (count > 0) {
      throw new ConflictException('The accident has photos or documents; close it instead of deleting it');
    }

    await this.dataSource.getRepository(VehicleAccidentEntity).delete({ id, tenantId });
    publishVehicleEvent(this.publisher, tenantId, 'vehicle.accident.deleted', {
      accident: { id, accidentNumber: accident.accidentNumber, vehicleId: accident.vehicleId },
    });
  }

  private fields(dto: VehicleAccidentFieldsDto): Partial<VehicleAccidentEntity> {
    const out: Partial<VehicleAccidentEntity> = {};
    const assign = <K extends keyof VehicleAccidentEntity>(key: K, value: VehicleAccidentEntity[K] | undefined) => {
      if (value !== undefined) {
        out[key] = value;
      }
    };
    const money = (value: number | null | undefined) =>
      value === undefined ? undefined : value === null ? null : roundMoney(value).toFixed(2);
    const coord = (value: number | null | undefined) =>
      value === undefined ? undefined : value === null ? null : roundCoordinate(value).toFixed(6);

    assign('address', dto.address);
    assign('lat', coord(dto.lat));
    assign('lon', coord(dto.lon));
    assign('driverUserId', dto.driverUserId);
    assign('driverName', dto.driverName);
    assign('tripId', dto.tripId);
    assign('fault', dto.fault);
    assign('circumstances', dto.circumstances);
    assign('conditions', dto.conditions);
    assign('odometerKm', dto.odometerKm);
    assign('injuries', dto.injuries);
    assign('injuriesDescription', dto.injuriesDescription);
    assign('policeInvolved', dto.policeInvolved);
    assign('policeReportNumber', dto.policeReportNumber);
    assign('policeStation', dto.policeStation);
    assign('vehicleDrivable', dto.vehicleDrivable);
    assign(
      'otherParties',
      dto.otherParties?.map((p) => ({
        name: p.name ?? null,
        address: p.address ?? null,
        phone: p.phone ?? null,
        email: p.email || null,
        licensePlate: p.licensePlate ?? null,
        vehicle: p.vehicle ?? null,
        insurer: p.insurer ?? null,
        policyNumber: p.policyNumber ?? null,
        greenCardNumber: p.greenCardNumber ?? null,
        damage: p.damage ?? null,
      })),
    );
    assign(
      'witnesses',
      dto.witnesses?.map((w) => ({ name: w.name ?? null, address: w.address ?? null, phone: w.phone ?? null })),
    );
    assign('damageDescription', dto.damageDescription);
    assign('estimatedDamage', money(dto.estimatedDamage));
    assign('repairCost', money(dto.repairCost));
    assign('insuranceReimbursement', money(dto.insuranceReimbursement));
    assign('deductible', money(dto.deductible));
    assign('insurer', dto.insurer);
    assign('insuranceClaimNumber', dto.insuranceClaimNumber);
    assign('notes', dto.notes);

    return out;
  }

  private async validateRefs(tenantId: string, vehicleId: string, dto: VehicleAccidentFieldsDto): Promise<void> {
    if (dto.driverUserId) {
      await this.vehicles.assertUserInTenant(tenantId, dto.driverUserId);
    }

    if (dto.tripId) {
      const rows = await this.dataSource.query(
        `SELECT id FROM billing_vehicle_trips WHERE id = $1 AND tenant_id = $2 AND vehicle_id = $3`,
        [dto.tripId, tenantId, vehicleId],
      );

      if (rows.length === 0) {
        throw new BadRequestException('Unknown trip of this vehicle');
      }
    }
  }

  private async lockAccident(manager: EntityManager, tenantId: string, id: string): Promise<VehicleAccidentEntity> {
    const accident = await manager
      .getRepository(VehicleAccidentEntity)
      .createQueryBuilder('a')
      .setLock('pessimistic_write')
      .where('a.id = :id AND a.tenant_id = :tenantId', { id, tenantId })
      .getOne();

    if (!accident) {
      throw new NotFoundException('Accident not found');
    }

    return accident;
  }

  async mapMany(accidents: VehicleAccidentEntity[]): Promise<VehicleAccidentResponseDto[]> {
    if (accidents.length === 0) {
      return [];
    }

    const ids = accidents.map((a) => a.id);
    const [extras, attachments] = await Promise.all([
      this.dataSource.query(
        `SELECT a.id, v.license_plate, t.sequence AS trip_sequence
           FROM billing_vehicle_accidents a JOIN billing_vehicles v ON v.id = a.vehicle_id
           LEFT JOIN billing_vehicle_trips t ON t.id = a.trip_id
          WHERE a.id = ANY($1::uuid[])`,
        [ids],
      ) as Promise<Array<{ id: string; license_plate: string | null; trip_sequence: number | null }>>,
      this.dataSource.getRepository(VehicleAttachmentEntity).find({
        where: ids.map((ownerId) => ({ ownerType: VehicleAttachmentOwner.ACCIDENT, ownerId })),
        order: { createdAt: 'ASC' },
      }),
    ]);
    const byId = new Map(extras.map((row) => [row.id, row]));

    return accidents.map((a) => {
      const repair = toNumberOrNull(a.repairCost);
      const reimbursement = toNumberOrNull(a.insuranceReimbursement);

      return {
        id: a.id,
        tenantId: a.tenantId,
        vehicleId: a.vehicleId,
        licensePlate: byId.get(a.id)?.license_plate ?? null,
        accidentNumber: a.accidentNumber,
        occurredAt: a.occurredAt,
        address: a.address,
        lat: toNumberOrNull(a.lat),
        lon: toNumberOrNull(a.lon),
        driverUserId: a.driverUserId,
        driverName: a.driverName,
        tripId: a.tripId,
        tripSequence: byId.get(a.id)?.trip_sequence ?? null,
        status: a.status,
        fault: a.fault,
        description: a.description,
        circumstances: a.circumstances,
        conditions: a.conditions,
        odometerKm: a.odometerKm,
        injuries: a.injuries,
        injuriesDescription: a.injuriesDescription,
        policeInvolved: a.policeInvolved,
        policeReportNumber: a.policeReportNumber,
        policeStation: a.policeStation,
        vehicleDrivable: a.vehicleDrivable,
        otherParties: a.otherParties ?? [],
        witnesses: a.witnesses ?? [],
        damageDescription: a.damageDescription,
        estimatedDamage: toNumberOrNull(a.estimatedDamage),
        repairCost: repair,
        insuranceReimbursement: reimbursement,
        deductible: toNumberOrNull(a.deductible),
        netCost: repair === null ? null : roundMoney(repair - (reimbursement ?? 0)),
        currency: a.currency,
        insurer: a.insurer,
        insuranceClaimNumber: a.insuranceClaimNumber,
        closedAt: a.closedAt,
        notes: a.notes,
        attachments: attachments.filter((f) => f.ownerId === a.id).map((f) => mapAttachment(f)),
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      };
    });
  }

  // ── Attachments ────────────────────────────────────────────────────────────

  async listAttachments(
    scope: VehicleViewScope,
    ownerType: VehicleAttachmentOwner,
    ownerId: string,
  ): Promise<VehicleAttachmentResponseDto[]> {
    await this.assertOwner(scope.tenantFilter, ownerType, ownerId);

    const rows = await this.dataSource
      .getRepository(VehicleAttachmentEntity)
      .find({ where: { ownerType, ownerId }, order: { createdAt: 'ASC' } });

    return rows.map((row) => mapAttachment(row));
  }

  async upload(
    tenantId: string,
    userId: string | null,
    ownerType: VehicleAttachmentOwner,
    ownerId: string,
    file: UploadedVehicleFile | undefined,
    caption?: string | null,
  ): Promise<VehicleAttachmentResponseDto> {
    await this.assertOwner(tenantId, ownerType, ownerId);

    if (!file?.buffer?.length) {
      throw new BadRequestException('A file is required');
    }

    const size = file.buffer.byteLength;
    const maxBytes = Number(process.env.BILLING_VEHICLE_ATTACHMENT_MAX_BYTES) || VEHICLE_ATTACHMENT_DEFAULT_MAX_BYTES;

    if (size > maxBytes) {
      throw new PayloadTooLargeException('The file exceeds the maximum attachment size');
    }

    // The content decides the type (the client's MIME type is not trusted): photos and PDF only.
    const contentType = sniffAttachmentType(file.buffer);

    if (!contentType || !VEHICLE_ATTACHMENT_MIME_TYPES.has(contentType)) {
      throw new BadRequestException('Only JPEG, PNG, WebP, HEIC images and PDF documents can be attached');
    }

    const [{ count }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM billing_vehicle_attachments WHERE owner_type = $1 AND owner_id = $2`,
      [ownerType, ownerId],
    );

    if (count >= MAX_ATTACHMENTS_PER_OWNER) {
      throw new BadRequestException(`At most ${MAX_ATTACHMENTS_PER_OWNER} files per record`);
    }

    const id = randomUUID();
    const fileName = sanitizeFileName(file.originalname || 'attachment', contentType);
    const storageKey = `${tenantId}/${ownerType}/${ownerId}/${id}-${fileName}`;

    await this.fileStorage.writeFile(FileStorageScope.vehicleDocuments, storageKey, file.buffer);

    const stored = await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.vehicleDocuments,
      storageKey,
      content: file.buffer,
    });
    const row = await this.dataSource.getRepository(VehicleAttachmentEntity).save({
      id,
      tenantId,
      ownerType,
      ownerId,
      storedFileId: stored.id,
      storageKey,
      fileName,
      contentType,
      byteSize: String(size),
      caption: caption?.trim() || null,
      createdByUserId: userId,
    });
    const response = mapAttachment(row);

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.attachment.created', {
      attachment: toVehicleAttachmentWebhookPayload(response),
    });

    return response;
  }

  async download(
    scope: VehicleViewScope,
    attachmentId: string,
  ): Promise<{ meta: VehicleAttachmentResponseDto; buffer: Buffer }> {
    const row = await this.findAttachment(scope.tenantFilter, attachmentId);

    return {
      meta: mapAttachment(row),
      buffer: await this.fileStorage.readFile(FileStorageScope.vehicleDocuments, row.storageKey),
    };
  }

  /** Image bytes for the in-app preview; other types are refused (they are downloaded through the spooler). */
  async preview(
    scope: VehicleViewScope,
    attachmentId: string,
  ): Promise<{ meta: VehicleAttachmentResponseDto; buffer: Buffer }> {
    const row = await this.findAttachment(scope.tenantFilter, attachmentId);

    if (!PREVIEWABLE_IMAGES.has(row.contentType)) {
      throw new UnsupportedMediaTypeException('Only JPEG, PNG and WebP photos can be previewed');
    }

    return {
      meta: mapAttachment(row),
      buffer: await this.fileStorage.readFile(FileStorageScope.vehicleDocuments, row.storageKey),
    };
  }

  async attachmentMeta(scope: VehicleViewScope, attachmentId: string): Promise<{ meta: VehicleAttachmentResponseDto }> {
    return { meta: mapAttachment(await this.findAttachment(scope.tenantFilter, attachmentId)) };
  }

  async deleteAttachment(tenantId: string, attachmentId: string): Promise<void> {
    const row = await this.findAttachment(tenantId, attachmentId);

    await this.dataSource.getRepository(VehicleAttachmentEntity).delete({ id: row.id });
    publishVehicleEvent(this.publisher, tenantId, 'vehicle.attachment.deleted', {
      attachment: toVehicleAttachmentWebhookPayload(mapAttachment(row)),
    });
  }

  private async findAttachment(tenantFilter: string | null, id: string): Promise<VehicleAttachmentEntity> {
    const row = await this.dataSource.getRepository(VehicleAttachmentEntity).findOne({ where: { id } });

    if (!row || (tenantFilter !== null && row.tenantId !== tenantFilter)) {
      throw new NotFoundException('Attachment not found');
    }

    return row;
  }

  private async assertOwner(
    tenantFilter: string | null,
    ownerType: VehicleAttachmentOwner,
    ownerId: string,
  ): Promise<void> {
    const table = OWNER_TABLES[ownerType];

    if (!table) {
      throw new BadRequestException('Unknown attachment owner');
    }

    const rows = await this.dataSource.query(
      `SELECT id FROM ${table} WHERE id = $1 ${tenantFilter !== null ? 'AND tenant_id = $2' : ''}`,
      tenantFilter !== null ? [ownerId, tenantFilter] : [ownerId],
    );

    if (rows.length === 0) {
      throw new NotFoundException('Record not found');
    }
  }
}

export function mapAttachment(row: VehicleAttachmentEntity): VehicleAttachmentResponseDto {
  return {
    id: row.id,
    ownerType: row.ownerType,
    ownerId: row.ownerId,
    fileName: row.fileName,
    contentType: row.contentType,
    byteSize: Number(row.byteSize),
    caption: row.caption,
    isImage: row.contentType.startsWith('image/'),
    createdAt: row.createdAt,
  };
}

/** Detects the file type from its leading bytes (JPEG, PNG, WebP, HEIC / HEIF, PDF); null when unknown. */
export function sniffAttachmentType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }

  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }

  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);

    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(brand)) {
      return 'image/heic';
    }

    if (['mif1', 'msf1'].includes(brand)) {
      return 'image/heif';
    }
  }

  if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-') {
    return 'application/pdf';
  }

  return null;
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

/** Safe file name (no path parts, control or special characters) with the extension of the detected type. */
export function sanitizeFileName(name: string, contentType: string): string {
  const base = name
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[^.]*$/, '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._ -]+/gu, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  return `${base || 'file'}.${EXTENSIONS[contentType] ?? 'bin'}`;
}
