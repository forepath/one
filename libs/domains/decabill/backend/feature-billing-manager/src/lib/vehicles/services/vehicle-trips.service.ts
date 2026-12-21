import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { toVehicleTripWebhookPayload } from '../../notifications/billing-notification.payloads';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import {
  VEHICLE_TRIP_BILLING_FIELDS,
  VEHICLE_TRIP_EDIT_DAYS_DEFAULT,
  VEHICLE_TRIP_EDIT_DAYS_SETTING,
  VehicleTripSource,
  VehicleTripStatus,
  VehicleTripType,
} from '../constants/vehicle.constants';
import type {
  CreateVehicleTripDto,
  ImportVehicleTripGpxDto,
  PaginatedVehicleResponseDto,
  ProjectTripResponseDto,
  UpdateVehicleTripDto,
  VehicleTrackResponseDto,
  VehicleTripListQueryDto,
  VehicleTripResponseDto,
  VehicleTripRevisionResponseDto,
} from '../dto/vehicle.dto';
import { VehicleTripRevisionEntity } from '../entities/vehicle-trip-revision.entity';
import { VehicleTripEntity, type VehicleTripWaypoint } from '../entities/vehicle-trip.entity';
import { VehicleEntity } from '../entities/vehicle.entity';
import { roundCoordinate, simplifyTrack, trackLengthMeters } from '../utils/geo.util';
import { parseGpxTrack, type GpxPoint } from '../utils/gpx.util';
import {
  intSetting,
  likeTerm,
  publishVehicleEvent,
  toNumberOrNull,
  type VehicleViewScope,
} from '../utils/vehicle-scope.util';

import { VehiclesService } from './vehicles.service';

/** Editable logbook fields (revision diff). */
const TRIP_FIELDS = [
  'tripType',
  'startedAt',
  'endedAt',
  'startOdometerKm',
  'endOdometerKm',
  'driverUserId',
  'driverName',
  'startAddress',
  'startLat',
  'startLon',
  'endAddress',
  'endLat',
  'endLon',
  'waypoints',
  'route',
  'purpose',
  'businessPartner',
  'notes',
  'projectId',
  'billable',
] as const;

type TripField = (typeof TRIP_FIELDS)[number];

/** Location fields that are never stored for private trips (privacy: only the distance is recorded). */
const PRIVATE_CLEARED: TripField[] = [
  'startAddress',
  'startLat',
  'startLon',
  'endAddress',
  'endLat',
  'endLon',
  'waypoints',
  'route',
  'purpose',
  'businessPartner',
  'projectId',
];
/** Trips may end at most this far in the future (clock skew of devices). */
const FUTURE_TOLERANCE_MS = 15 * 60_000;
const TRACK_DISPLAY_TOLERANCE_M = 5;

interface TripListRow {
  id: string;
  vehicle_number: string | null;
  license_plate: string | null;
  project_name: string | null;
  invoice_number: string | null;
  gap_km: string | null;
}

/**
 * The logbook (Fahrtenbuch): contemporaneous, gap-free and tamper-evident.
 *
 * - Business trips need date / time, odometer at start and end, destination, purpose and business partner; private
 *   trips only the distance (no locations are stored); commutes the distance.
 * - Entries are numbered per vehicle (`sequence`) and never deleted: cancellations are voided with a reason.
 * - Until `editableUntil` (`BILLING_VEHICLE_TRIP_EDIT_DAYS`, default 7 days after recording) an entry may be edited;
 *   afterwards only documented corrections with a reason are accepted. Every change keeps the previous state as an
 *   append-only revision.
 * - Odometer readings and times of a vehicle's trips must not overlap; gaps are reported (`odometerGapKm`).
 */
@Injectable()
export class VehicleTripsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly vehicles: VehiclesService,
    @Optional() private readonly publisher?: BillingNotificationPublisher,
  ) {}

  // ── Reads ────────────────────────────────────────────────────────────────

  async list(
    scope: VehicleViewScope,
    query: VehicleTripListQueryDto,
  ): Promise<PaginatedVehicleResponseDto<VehicleTripResponseDto>> {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const qb = this.dataSource.getRepository(VehicleTripEntity).createQueryBuilder('t');

    if (scope.tenantFilter !== null) {
      qb.where('t.tenant_id = :tenantId', { tenantId: scope.tenantFilter });
    }

    if (query.vehicleId) {
      qb.andWhere('t.vehicle_id = :vehicleId', { vehicleId: query.vehicleId });
    }

    if (query.projectId) {
      qb.andWhere('t.project_id = :projectId', { projectId: query.projectId });
    }

    if (query.driverUserId) {
      qb.andWhere('t.driver_user_id = :driverUserId', { driverUserId: query.driverUserId });
    }

    if (query.tripType) {
      qb.andWhere('t.trip_type = :tripType', { tripType: query.tripType });
    }

    if (query.tripStatus === 'active') {
      qb.andWhere(`t.status <> 'voided'`);
    } else if (query.tripStatus) {
      qb.andWhere('t.status = :tripStatus', { tripStatus: query.tripStatus });
    }

    if (query.from) {
      qb.andWhere('t.ended_at >= :from', { from: new Date(query.from) });
    }

    if (query.to) {
      qb.andWhere('t.started_at <= :to', { to: new Date(query.to) });
    }

    if (query.unbilledOnly === 'true') {
      qb.andWhere(`t.billed_at IS NULL AND t.status = 'complete' AND t.trip_type = 'business' AND t.billable`);
    }

    if (query.search?.trim()) {
      qb.andWhere(
        `(t.purpose ILIKE :term OR t.business_partner ILIKE :term OR t.start_address ILIKE :term
          OR t.end_address ILIKE :term OR t.driver_name ILIKE :term OR t.notes ILIKE :term
          OR EXISTS (SELECT 1 FROM billing_vehicles sv WHERE sv.id = t.vehicle_id AND sv.license_plate ILIKE :term))`,
        { term: likeTerm(query.search) },
      );
    }

    const [rows, total] = await qb
      .orderBy('t.started_at', 'DESC')
      .addOrderBy('t.sequence', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return { items: await this.mapMany(rows), total, limit, offset };
  }

  async get(scope: VehicleViewScope, id: string): Promise<VehicleTripResponseDto> {
    return (await this.mapMany([await this.findInScope(scope, id)]))[0];
  }

  async revisions(scope: VehicleViewScope, id: string): Promise<VehicleTripRevisionResponseDto[]> {
    const trip = await this.findInScope(scope, id);
    const rows = await this.dataSource
      .getRepository(VehicleTripRevisionEntity)
      .find({ where: { tripId: trip.id }, order: { revision: 'DESC' } });

    return rows.map((row) => ({
      id: row.id,
      revision: row.revision,
      changedFields: row.changedFields ? row.changedFields.split(',') : [],
      reason: row.reason,
      afterLock: row.afterLock,
      changedByUserId: row.changedByUserId,
      changedAt: row.changedAt,
      snapshot: row.snapshot,
    }));
  }

  /** Recorded track of a (non-private) trip, thinned out for display. */
  async track(scope: VehicleViewScope, id: string): Promise<VehicleTrackResponseDto> {
    const trip = await this.findInScope(scope, id);

    if (trip.tripType === VehicleTripType.PRIVATE) {
      return { tripId: trip.id, points: [], simplified: false, totalPoints: 0, distanceKm: null };
    }

    const rows: Array<{ lat: string; lon: string; recorded_at: Date; speed_kmh: string | null }> =
      await this.dataSource.query(
        `SELECT lat, lon, recorded_at, speed_kmh FROM billing_vehicle_positions
          WHERE trip_id = $1 ORDER BY recorded_at LIMIT 100000`,
        [trip.id],
      );
    const points = rows.map((row) => ({
      lat: Number(row.lat),
      lon: Number(row.lon),
      recordedAt: row.recorded_at,
      speedKmh: toNumberOrNull(row.speed_kmh),
    }));
    const simplified = simplifyTrack(points, TRACK_DISPLAY_TOLERANCE_M);

    return {
      tripId: trip.id,
      points: simplified,
      simplified: simplified.length < points.length,
      totalPoints: points.length,
      distanceKm: trip.trackDistanceM !== null ? Math.round(trip.trackDistanceM / 100) / 10 : null,
    };
  }

  /** Business trips of a project (customer view: no driver, no track). */
  async listForProject(
    projectId: string,
    limit = 50,
    offset = 0,
  ): Promise<PaginatedVehicleResponseDto<ProjectTripResponseDto>> {
    const [rows, [{ total }]] = await Promise.all([
      this.dataSource.query(
        `SELECT t.id, t.started_at, t.ended_at, t.start_odometer_km, t.end_odometer_km, t.start_address, t.end_address,
                t.purpose, t.billed_at, t.invoice_id, v.license_plate
           FROM billing_vehicle_trips t JOIN billing_vehicles v ON v.id = t.vehicle_id
          WHERE t.project_id = $1 AND t.trip_type = 'business' AND t.status = 'complete'
          ORDER BY t.started_at DESC LIMIT $2 OFFSET $3`,
        [projectId, limit, offset],
      ) as Promise<
        Array<{
          id: string;
          started_at: Date;
          ended_at: Date;
          start_odometer_km: number;
          end_odometer_km: number;
          start_address: string | null;
          end_address: string | null;
          purpose: string | null;
          billed_at: Date | null;
          invoice_id: string | null;
          license_plate: string | null;
        }>
      >,
      this.dataSource.query(
        `SELECT COUNT(*)::int AS total FROM billing_vehicle_trips
          WHERE project_id = $1 AND trip_type = 'business' AND status = 'complete'`,
        [projectId],
      ) as Promise<Array<{ total: number }>>,
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        startedAt: row.started_at,
        endedAt: row.ended_at,
        durationMinutes: minutesBetween(row.started_at, row.ended_at),
        distanceKm: row.end_odometer_km - row.start_odometer_km,
        startAddress: row.start_address,
        endAddress: row.end_address,
        purpose: row.purpose,
        licensePlate: row.license_plate,
        billedAt: row.billed_at,
        invoiceId: row.invoice_id,
      })),
      total,
      limit,
      offset,
    };
  }

  async findInScope(scope: VehicleViewScope, id: string): Promise<VehicleTripEntity> {
    const trip = await this.dataSource.getRepository(VehicleTripEntity).findOne({ where: { id } });

    if (!trip || (scope.tenantFilter !== null && trip.tenantId !== scope.tenantFilter)) {
      throw new NotFoundException('Trip not found');
    }

    return trip;
  }

  // ── Writes ───────────────────────────────────────────────────────────────

  async create(
    tenantId: string,
    userId: string | null,
    dto: CreateVehicleTripDto,
    source: VehicleTripSource = VehicleTripSource.MANUAL,
    track?: GpxPoint[],
  ): Promise<VehicleTripResponseDto> {
    const trip = await this.dataSource.transaction(async (manager) => {
      const vehicle = await this.lockVehicle(manager, tenantId, dto.vehicleId);
      const startedAt = parseDate(dto.startedAt, 'startedAt');
      const endedAt = parseDate(dto.endedAt, 'endedAt');
      const startOdometerKm = dto.startOdometerKm ?? (await this.lastEndOdometer(manager, vehicle));
      const draft: Partial<VehicleTripEntity> = {
        tenantId,
        vehicleId: vehicle.id,
        tripType: dto.tripType ?? VehicleTripType.BUSINESS,
        source,
        startedAt,
        endedAt,
        startOdometerKm,
        endOdometerKm: dto.endOdometerKm,
        driverUserId: dto.driverUserId ?? (dto.driverName ? null : vehicle.defaultDriverUserId),
        driverName: dto.driverName?.trim() || (dto.driverUserId ? null : vehicle.defaultDriverName),
        startAddress: dto.startAddress ?? null,
        startLat: coordinate(dto.startLat),
        startLon: coordinate(dto.startLon),
        endAddress: dto.endAddress ?? null,
        endLat: coordinate(dto.endLat),
        endLon: coordinate(dto.endLon),
        waypoints: normalizeWaypoints(dto.waypoints),
        route: dto.route ?? null,
        purpose: dto.purpose ?? null,
        businessPartner: dto.businessPartner ?? null,
        notes: dto.notes ?? null,
        projectId: dto.projectId ?? null,
        billable: dto.billable ?? true,
        createdByUserId: userId,
      };
      const classified = dto.tripType !== undefined;

      applyPrivacy(draft);
      await this.validate(manager, tenantId, vehicle, draft, null);

      const [{ next }] = await manager.query(
        `SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM billing_vehicle_trips WHERE vehicle_id = $1`,
        [vehicle.id],
      );
      const entity = manager.getRepository(VehicleTripEntity).create({
        ...draft,
        sequence: Number(next),
        status:
          classified && missingFields(draft).length === 0 ? VehicleTripStatus.COMPLETE : VehicleTripStatus.INCOMPLETE,
        editableUntil: new Date(Date.now() + this.editDays() * 86_400_000),
        revision: 1,
      });
      const saved = await manager.getRepository(VehicleTripEntity).save(entity);

      await this.vehicles.recordOdometer(manager, vehicle.id, saved.endOdometerKm, saved.endedAt);

      if (track && track.length > 0 && saved.tripType !== VehicleTripType.PRIVATE) {
        await this.storeTrack(manager, saved, track, source);
      }

      await this.syncPositions(manager, saved);

      // Track statistics were written by SQL after the insert: return the stored row.
      return await manager.getRepository(VehicleTripEntity).findOneOrFail({ where: { id: saved.id } });
    });
    const response = (await this.mapMany([trip]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.trip.created', {
      trip: toVehicleTripWebhookPayload(response),
    });

    return response;
  }

  async importGpx(
    tenantId: string,
    userId: string | null,
    dto: ImportVehicleTripGpxDto,
    file: Buffer,
  ): Promise<VehicleTripResponseDto> {
    const points = parseGpxTrack(file);
    const distanceKm = trackLengthMeters(points) / 1000;
    const vehicle = await this.vehicles.findForTenant(tenantId, dto.vehicleId);
    const start = dto.startOdometerKm ?? (await this.lastEndOdometer(this.dataSource.manager, vehicle));
    const first = points[0];
    const last = points[points.length - 1];

    return await this.create(
      tenantId,
      userId,
      {
        vehicleId: dto.vehicleId,
        tripType: dto.tripType,
        startedAt: first.recordedAt.toISOString(),
        endedAt: last.recordedAt.toISOString(),
        startOdometerKm: start,
        endOdometerKm: dto.endOdometerKm ?? start + Math.max(0, Math.round(distanceKm)),
        startLat: first.lat,
        startLon: first.lon,
        endLat: last.lat,
        endLon: last.lon,
        purpose: dto.purpose,
        businessPartner: dto.businessPartner,
        projectId: dto.projectId,
        driverUserId: dto.driverUserId,
        driverName: dto.driverName,
      },
      VehicleTripSource.GPX,
      points,
    );
  }

  /** Attaches a GPX track to an existing (non-private) trip; positions outside the trip period are ignored. */
  async attachGpx(tenantId: string, tripId: string, file: Buffer): Promise<VehicleTripResponseDto> {
    const points = parseGpxTrack(file);
    const trip = await this.dataSource.transaction(async (manager) => {
      const locked = await this.lockTrip(manager, tenantId, tripId);

      if (locked.tripType === VehicleTripType.PRIVATE) {
        throw new BadRequestException('Private trips store no locations');
      }

      if (locked.status === VehicleTripStatus.VOIDED) {
        throw new ConflictException('The trip is voided');
      }

      const inside = points.filter(
        (p) =>
          p.recordedAt.getTime() >= locked.startedAt.getTime() - 60_000 &&
          p.recordedAt.getTime() <= locked.endedAt.getTime() + 60_000,
      );

      if (inside.length < 2) {
        throw new BadRequestException('The GPX track does not cover the trip period');
      }

      await manager.query(`DELETE FROM billing_vehicle_positions WHERE trip_id = $1`, [locked.id]);
      await this.storeTrack(manager, locked, inside, VehicleTripSource.GPX);

      return await manager.getRepository(VehicleTripEntity).findOneOrFail({ where: { id: locked.id } });
    });
    const response = (await this.mapMany([trip]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.trip.updated', {
      trip: toVehicleTripWebhookPayload(response),
      changed: ['track'],
    });

    return response;
  }

  async update(
    tenantId: string,
    userId: string | null,
    tripId: string,
    dto: UpdateVehicleTripDto,
  ): Promise<VehicleTripResponseDto> {
    const trip = await this.dataSource.transaction(async (manager) => {
      const current = await this.lockTrip(manager, tenantId, tripId);

      if (current.status === VehicleTripStatus.VOIDED) {
        throw new ConflictException('Voided trips cannot be changed');
      }

      const vehicle = await this.lockVehicle(manager, tenantId, current.vehicleId);
      const next: Partial<VehicleTripEntity> = { ...current };
      const set = <K extends TripField>(key: K, value: VehicleTripEntity[K] | undefined) => {
        if (value !== undefined) {
          (next as Record<string, unknown>)[key] = value;
        }
      };

      set('tripType', dto.tripType);
      set('startedAt', dto.startedAt !== undefined ? parseDate(dto.startedAt, 'startedAt') : undefined);
      set('endedAt', dto.endedAt !== undefined ? parseDate(dto.endedAt, 'endedAt') : undefined);
      set('startOdometerKm', dto.startOdometerKm);
      set('endOdometerKm', dto.endOdometerKm);
      set('driverUserId', dto.driverUserId);
      set('driverName', dto.driverName === undefined ? undefined : dto.driverName?.trim() || null);
      set('startAddress', dto.startAddress);
      set('startLat', dto.startLat === undefined ? undefined : coordinate(dto.startLat));
      set('startLon', dto.startLon === undefined ? undefined : coordinate(dto.startLon));
      set('endAddress', dto.endAddress);
      set('endLat', dto.endLat === undefined ? undefined : coordinate(dto.endLat));
      set('endLon', dto.endLon === undefined ? undefined : coordinate(dto.endLon));
      set('waypoints', dto.waypoints === undefined ? undefined : normalizeWaypoints(dto.waypoints));
      set('route', dto.route);
      set('purpose', dto.purpose);
      set('businessPartner', dto.businessPartner);
      set('notes', dto.notes);
      set('projectId', dto.projectId);
      set('billable', dto.billable);
      applyPrivacy(next);

      const changed = TRIP_FIELDS.filter((field) => !sameValue(current[field], next[field]));

      if (changed.length === 0) {
        return current;
      }

      if (
        current.billedAt &&
        changed.some((field) => (VEHICLE_TRIP_BILLING_FIELDS as readonly string[]).includes(field))
      ) {
        throw new ConflictException(
          'The trip is billed: times, odometer readings, trip type and project can no longer change',
        );
      }

      const afterLock = Date.now() > current.editableUntil.getTime();
      const reason = dto.reason?.trim() || null;

      if (afterLock && !reason) {
        throw new BadRequestException('The edit period of this logbook entry has ended: a correction needs a reason');
      }

      await this.validate(manager, tenantId, vehicle, next, current.id);
      await this.addRevision(manager, current, changed, reason, afterLock, userId);

      // Another driver or day: the frozen internal cost rate no longer applies (valued again by the next run).
      if (changed.some((field) => field === 'driverUserId' || field === 'startedAt' || field === 'endedAt')) {
        next.costRateNet = null;
        next.costCurrency = null;
      }

      const status = missingFields(next).length === 0 ? VehicleTripStatus.COMPLETE : VehicleTripStatus.INCOMPLETE;
      const saved = await manager.getRepository(VehicleTripEntity).save({
        ...next,
        id: current.id,
        status,
        revision: current.revision + 1,
      } as VehicleTripEntity);

      await this.vehicles.recordOdometer(manager, vehicle.id, saved.endOdometerKm, saved.endedAt);
      await this.syncPositions(manager, saved, current);

      return await manager.getRepository(VehicleTripEntity).findOneOrFail({ where: { id: saved.id } });
    });
    const response = (await this.mapMany([trip]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.trip.updated', {
      trip: toVehicleTripWebhookPayload(response),
    });

    return response;
  }

  async void(tenantId: string, userId: string | null, tripId: string, reason: string): Promise<VehicleTripResponseDto> {
    const trip = await this.dataSource.transaction(async (manager) => {
      const current = await this.lockTrip(manager, tenantId, tripId);

      if (current.status === VehicleTripStatus.VOIDED) {
        throw new ConflictException('The trip is already voided');
      }

      if (current.billedAt) {
        throw new ConflictException('Billed trips cannot be voided');
      }

      await this.addRevision(
        manager,
        current,
        ['status'],
        reason,
        Date.now() > current.editableUntil.getTime(),
        userId,
      );

      await manager.query(`UPDATE billing_vehicle_positions SET trip_id = NULL WHERE trip_id = $1`, [current.id]);

      return await manager.getRepository(VehicleTripEntity).save({
        ...current,
        status: VehicleTripStatus.VOIDED,
        voidedAt: new Date(),
        voidReason: reason,
        revision: current.revision + 1,
      });
    });
    const response = (await this.mapMany([trip]))[0];

    publishVehicleEvent(this.publisher, tenantId, 'vehicle.trip.voided', {
      trip: toVehicleTripWebhookPayload(response),
    });

    return response;
  }

  /**
   * Telematics ingest: stores positions (duplicates by timestamp are ignored), attaches them to the covering business /
   * commute trip and drops positions that fall into a private trip. Raises the odometer from reported readings.
   */
  async ingestPositions(
    tenantId: string,
    vehicle: VehicleEntity,
    positions: Array<{
      recordedAt: string;
      lat: number;
      lon: number;
      speedKmh?: number | null;
      heading?: number | null;
      odometerKm?: number | null;
    }>,
  ): Promise<{ accepted: number; ignored: number }> {
    const now = Date.now();
    const valid = positions
      .map((p) => ({ ...p, at: new Date(p.recordedAt) }))
      .filter((p) => !Number.isNaN(p.at.getTime()) && p.at.getTime() <= now + FUTURE_TOLERANCE_MS);

    if (valid.length === 0) {
      return { accepted: 0, ignored: positions.length };
    }

    const accepted = await this.dataSource.transaction(async (manager) => {
      const from = new Date(Math.min(...valid.map((p) => p.at.getTime())));
      const to = new Date(Math.max(...valid.map((p) => p.at.getTime())));
      const trips: Array<{ id: string; trip_type: string; started_at: Date; ended_at: Date }> = await manager.query(
        `SELECT id, trip_type, started_at, ended_at FROM billing_vehicle_trips
          WHERE vehicle_id = $1 AND status <> 'voided' AND started_at <= $3 AND ended_at >= $2`,
        [vehicle.id, from, to],
      );
      let inserted = 0;

      for (const chunk of chunks(valid, 500)) {
        const values: unknown[] = [];
        const tuples: string[] = [];

        for (const p of chunk) {
          const covering = trips.find((t) => p.at >= t.started_at && p.at <= t.ended_at);

          if (covering?.trip_type === VehicleTripType.PRIVATE) {
            continue;
          }

          const base = values.length;

          values.push(
            tenantId,
            vehicle.id,
            covering?.id ?? null,
            p.at,
            roundCoordinate(p.lat),
            roundCoordinate(p.lon),
            p.speedKmh ?? null,
            p.heading ?? null,
            p.odometerKm ?? null,
            VehicleTripSource.TELEMATICS,
          );
          tuples.push(`(${Array.from({ length: 10 }, (_, i) => `$${base + i + 1}`).join(', ')})`);
        }

        if (tuples.length === 0) {
          continue;
        }

        const result: unknown[] = await manager.query(
          `INSERT INTO billing_vehicle_positions
             (tenant_id, vehicle_id, trip_id, recorded_at, lat, lon, speed_kmh, heading, odometer_km, source)
           VALUES ${tuples.join(', ')}
           ON CONFLICT (vehicle_id, recorded_at) DO NOTHING
           RETURNING id`,
          values,
        );

        inserted += Array.isArray(result) ? result.length : 0;
      }

      const odometers = valid.map((p) => p.odometerKm).filter((v): v is number => typeof v === 'number');

      if (odometers.length > 0) {
        await this.vehicles.recordOdometer(manager, vehicle.id, Math.max(...odometers), to);
      }

      for (const trip of trips) {
        await this.refreshTrackStats(manager, trip.id);
      }

      return inserted;
    });

    return { accepted, ignored: positions.length - accepted };
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private editDays(): number {
    return intSetting(VEHICLE_TRIP_EDIT_DAYS_SETTING, VEHICLE_TRIP_EDIT_DAYS_DEFAULT, 0, 365);
  }

  private async lockVehicle(manager: EntityManager, tenantId: string, vehicleId: string): Promise<VehicleEntity> {
    const vehicle = await manager
      .getRepository(VehicleEntity)
      .createQueryBuilder('v')
      .setLock('pessimistic_write')
      .where('v.id = :vehicleId AND v.tenant_id = :tenantId', { vehicleId, tenantId })
      .getOne();

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  private async lockTrip(manager: EntityManager, tenantId: string, tripId: string): Promise<VehicleTripEntity> {
    const trip = await manager
      .getRepository(VehicleTripEntity)
      .createQueryBuilder('t')
      .setLock('pessimistic_write')
      .where('t.id = :tripId AND t.tenant_id = :tenantId', { tripId, tenantId })
      .getOne();

    if (!trip) {
      throw new NotFoundException('Trip not found');
    }

    return trip;
  }

  /** End reading of the chronologically last trip, else the vehicle's odometer. */
  private async lastEndOdometer(manager: EntityManager, vehicle: VehicleEntity): Promise<number> {
    const rows: Array<{ end_odometer_km: number }> = await manager.query(
      `SELECT end_odometer_km FROM billing_vehicle_trips
        WHERE vehicle_id = $1 AND status <> 'voided' ORDER BY ended_at DESC, sequence DESC LIMIT 1`,
      [vehicle.id],
    );

    return rows[0]?.end_odometer_km ?? vehicle.odometerKm ?? vehicle.initialOdometerKm ?? 0;
  }

  private async validate(
    manager: EntityManager,
    tenantId: string,
    vehicle: VehicleEntity,
    trip: Partial<VehicleTripEntity>,
    exceptId: string | null,
  ): Promise<void> {
    const startedAt = trip.startedAt as Date;
    const endedAt = trip.endedAt as Date;
    const start = trip.startOdometerKm as number;
    const end = trip.endOdometerKm as number;

    if (endedAt.getTime() < startedAt.getTime()) {
      throw new BadRequestException('The trip must end after it started');
    }

    if (endedAt.getTime() > Date.now() + FUTURE_TOLERANCE_MS) {
      throw new BadRequestException('Trips cannot end in the future');
    }

    if (end < start) {
      throw new BadRequestException('The end odometer reading must not be lower than the start reading');
    }

    if (start < vehicle.initialOdometerKm) {
      throw new BadRequestException(
        `The start odometer reading is below the vehicle's initial reading of ${vehicle.initialOdometerKm} km`,
      );
    }

    if (trip.driverUserId) {
      await this.vehicles.assertUserInTenant(tenantId, trip.driverUserId);
    }

    if (trip.projectId) {
      if (trip.tripType !== VehicleTripType.BUSINESS) {
        throw new BadRequestException('Only business trips can be assigned to a project');
      }

      const rows = await manager.query(
        `SELECT p.id FROM billing_projects p JOIN users u ON u.id = p.user_id WHERE p.id = $1 AND u.tenant_id = $2`,
        [trip.projectId, tenantId],
      );

      if (rows.length === 0) {
        throw new BadRequestException('Unknown project');
      }
    }

    const overlaps: Array<{ sequence: number; kind: string }> = await manager.query(
      `SELECT sequence, CASE WHEN started_at < $3 AND ended_at > $2 THEN 'time' ELSE 'odometer' END AS kind
         FROM billing_vehicle_trips
        WHERE vehicle_id = $1 AND status <> 'voided' AND ($6::uuid IS NULL OR id <> $6::uuid)
          AND ((started_at < $3 AND ended_at > $2) OR (start_odometer_km < $5 AND end_odometer_km > $4))
        ORDER BY sequence LIMIT 1`,
      [vehicle.id, startedAt, endedAt, start, end, exceptId],
    );

    if (overlaps.length > 0) {
      throw new ConflictException(
        overlaps[0].kind === 'time'
          ? `The trip overlaps in time with logbook entry #${overlaps[0].sequence} of this vehicle`
          : `The odometer readings overlap with logbook entry #${overlaps[0].sequence} of this vehicle`,
      );
    }
  }

  private async addRevision(
    manager: EntityManager,
    current: VehicleTripEntity,
    changed: string[],
    reason: string | null,
    afterLock: boolean,
    userId: string | null,
  ): Promise<void> {
    const snapshot: Record<string, unknown> = { status: current.status };

    for (const field of TRIP_FIELDS) {
      snapshot[field] = current[field] instanceof Date ? (current[field] as Date).toISOString() : current[field];
    }

    await manager.getRepository(VehicleTripRevisionEntity).insert({
      tenantId: current.tenantId,
      tripId: current.id,
      revision: current.revision,
      snapshot,
      changedFields: changed.join(','),
      reason,
      afterLock,
      changedByUserId: userId,
    });
  }

  /** Stores a track for a trip and updates its track statistics. */
  private async storeTrack(
    manager: EntityManager,
    trip: VehicleTripEntity,
    points: GpxPoint[],
    source: VehicleTripSource,
  ): Promise<void> {
    for (const chunk of chunks(points, 500)) {
      const values: unknown[] = [];
      const tuples = chunk.map((p, i) => {
        const b = i * 8;

        values.push(trip.tenantId, trip.vehicleId, trip.id, p.recordedAt, p.lat, p.lon, p.speedKmh ?? null, source);

        return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8})`;
      });

      await manager.query(
        `INSERT INTO billing_vehicle_positions (tenant_id, vehicle_id, trip_id, recorded_at, lat, lon, speed_kmh, source)
         VALUES ${tuples.join(', ')}
         ON CONFLICT (vehicle_id, recorded_at) DO UPDATE SET trip_id = EXCLUDED.trip_id, lat = EXCLUDED.lat,
           lon = EXCLUDED.lon, speed_kmh = EXCLUDED.speed_kmh, source = EXCLUDED.source`,
        values,
      );
    }

    await this.refreshTrackStats(manager, trip.id);
  }

  /**
   * Keeps the stored positions consistent with the trip: private trips drop every position of their period (privacy),
   * other trips adopt the unassigned positions of their period and release those outside of it.
   */
  private async syncPositions(
    manager: EntityManager,
    trip: VehicleTripEntity,
    previous?: VehicleTripEntity,
  ): Promise<void> {
    if (trip.tripType === VehicleTripType.PRIVATE) {
      await manager.query(
        `DELETE FROM billing_vehicle_positions
          WHERE vehicle_id = $1 AND (trip_id = $2 OR (recorded_at >= $3 AND recorded_at <= $4))`,
        [trip.vehicleId, trip.id, trip.startedAt, trip.endedAt],
      );
      await manager.query(
        `UPDATE billing_vehicle_trips SET track_distance_m = NULL, track_point_count = 0 WHERE id = $1`,
        [trip.id],
      );

      return;
    }

    if (
      previous &&
      previous.startedAt.getTime() === trip.startedAt.getTime() &&
      previous.endedAt.getTime() === trip.endedAt.getTime()
    ) {
      return;
    }

    await manager.query(
      `UPDATE billing_vehicle_positions SET trip_id = NULL
        WHERE trip_id = $1 AND (recorded_at < $2 OR recorded_at > $3)`,
      [trip.id, trip.startedAt, trip.endedAt],
    );
    await manager.query(
      `UPDATE billing_vehicle_positions SET trip_id = $1
        WHERE vehicle_id = $2 AND trip_id IS NULL AND recorded_at >= $3 AND recorded_at <= $4`,
      [trip.id, trip.vehicleId, trip.startedAt, trip.endedAt],
    );
    await this.refreshTrackStats(manager, trip.id);
  }

  private async refreshTrackStats(manager: EntityManager, tripId: string): Promise<void> {
    const rows: Array<{ lat: string; lon: string }> = await manager.query(
      `SELECT lat, lon FROM billing_vehicle_positions WHERE trip_id = $1 ORDER BY recorded_at`,
      [tripId],
    );
    const points = rows.map((row) => ({ lat: Number(row.lat), lon: Number(row.lon) }));

    await manager.query(
      `UPDATE billing_vehicle_trips SET track_point_count = $2, track_distance_m = $3 WHERE id = $1`,
      [tripId, points.length, points.length >= 2 ? trackLengthMeters(points) : null],
    );
  }

  async mapMany(trips: VehicleTripEntity[]): Promise<VehicleTripResponseDto[]> {
    if (trips.length === 0) {
      return [];
    }

    const rows: TripListRow[] = await this.dataSource.query(
      `SELECT t.id, v.vehicle_number, v.license_plate, p.name AS project_name, i.invoice_number,
              (SELECT t.start_odometer_km - prev.end_odometer_km FROM billing_vehicle_trips prev
                WHERE prev.vehicle_id = t.vehicle_id AND prev.status <> 'voided' AND prev.id <> t.id
                  AND (prev.started_at, prev.sequence) < (t.started_at, t.sequence)
                ORDER BY prev.started_at DESC, prev.sequence DESC LIMIT 1) AS gap_km
         FROM billing_vehicle_trips t
         JOIN billing_vehicles v ON v.id = t.vehicle_id
         LEFT JOIN billing_projects p ON p.id = t.project_id
         LEFT JOIN billing_invoices i ON i.id = t.invoice_id
        WHERE t.id = ANY($1::uuid[])`,
      [trips.map((t) => t.id)],
    );
    const extras = new Map(rows.map((row) => [row.id, row]));
    const now = Date.now();

    return trips.map((t) => {
      const extra = extras.get(t.id);

      return {
        id: t.id,
        tenantId: t.tenantId,
        vehicleId: t.vehicleId,
        vehicleNumber: extra?.vehicle_number ?? null,
        licensePlate: extra?.license_plate ?? null,
        sequence: t.sequence,
        tripType: t.tripType,
        status: t.status,
        source: t.source,
        driverUserId: t.driverUserId,
        driverName: t.driverName,
        startedAt: t.startedAt,
        endedAt: t.endedAt,
        durationMinutes: minutesBetween(t.startedAt, t.endedAt),
        startOdometerKm: t.startOdometerKm,
        endOdometerKm: t.endOdometerKm,
        distanceKm: t.endOdometerKm - t.startOdometerKm,
        startAddress: t.startAddress,
        startLat: toNumberOrNull(t.startLat),
        startLon: toNumberOrNull(t.startLon),
        endAddress: t.endAddress,
        endLat: toNumberOrNull(t.endLat),
        endLon: toNumberOrNull(t.endLon),
        waypoints: t.waypoints ?? [],
        route: t.route,
        purpose: t.purpose,
        businessPartner: t.businessPartner,
        notes: t.notes,
        projectId: t.projectId,
        projectName: extra?.project_name ?? null,
        billable: t.billable,
        invoiceId: t.invoiceId,
        invoiceNumber: extra?.invoice_number ?? null,
        billedAt: t.billedAt,
        billedAmountNet: toNumberOrNull(t.billedAmountNet),
        trackDistanceKm: t.trackDistanceM !== null ? Math.round(t.trackDistanceM / 100) / 10 : null,
        trackPointCount: t.trackPointCount,
        revision: t.revision,
        editableUntil: t.editableUntil,
        locked: now > t.editableUntil.getTime() || t.billedAt !== null || t.status === VehicleTripStatus.VOIDED,
        voidedAt: t.voidedAt,
        voidReason: t.voidReason,
        missingFields: t.status === VehicleTripStatus.VOIDED ? [] : missingFields(t),
        odometerGapKm: extra?.gap_km === null || extra?.gap_km === undefined ? null : Number(extra.gap_km),
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      };
    });
  }
}

/** Mandatory logbook fields per trip type (German tax logbook requirements). */
export function missingFields(trip: Partial<VehicleTripEntity>): string[] {
  const missing: string[] = [];

  if (!trip.tripType) {
    missing.push('tripType');
  }

  if (!trip.driverUserId && !trip.driverName?.trim()) {
    missing.push('driver');
  }

  if (trip.tripType === VehicleTripType.BUSINESS) {
    if (!trip.endAddress?.trim()) {
      missing.push('endAddress');
    }

    if (!trip.purpose?.trim()) {
      missing.push('purpose');
    }

    if (!trip.businessPartner?.trim()) {
      missing.push('businessPartner');
    }
  }

  return missing;
}

/** Private trips record only the distance: locations, purpose and project are cleared. */
function applyPrivacy(trip: Partial<VehicleTripEntity>): void {
  if (trip.tripType !== VehicleTripType.PRIVATE) {
    return;
  }

  for (const field of PRIVATE_CLEARED) {
    (trip as Record<string, unknown>)[field] = null;
  }

  trip.billable = false;
}

function normalizeWaypoints(
  waypoints: Array<{ address?: string | null; lat?: number | null; lon?: number | null }> | null | undefined,
): VehicleTripWaypoint[] | null {
  if (!waypoints || waypoints.length === 0) {
    return null;
  }

  return waypoints
    .map((w) => ({
      address: w.address?.trim() || null,
      lat: typeof w.lat === 'number' ? roundCoordinate(w.lat) : null,
      lon: typeof w.lon === 'number' ? roundCoordinate(w.lon) : null,
    }))
    .filter((w) => w.address || (w.lat !== null && w.lon !== null));
}

function coordinate(value: number | null | undefined): string | null {
  return typeof value === 'number' && Number.isFinite(value) ? roundCoordinate(value).toFixed(6) : null;
}

function parseDate(value: string, field: string): Date {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`${field} must be a valid date`);
  }

  return date;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a instanceof Date ? a.getTime() : a) === (b instanceof Date ? b.getTime() : b);
  }

  if (typeof a === 'string' && typeof b === 'string' && /^-?\d+(\.\d+)?$/.test(a) && /^-?\d+(\.\d+)?$/.test(b)) {
    return Number(a) === Number(b);
  }

  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000));
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }

  return out;
}
