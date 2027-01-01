import {
  canSeeInternalCosts,
  getUserFromRequest,
  type RequestWithUser,
} from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/identity/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { TenantsGlobalViewsConfigService } from '../../services/tenants-global-views-config.service';
import { SpoolJobKind, SpoolOutputTarget } from '../../spooler/spooler.constants';
import { mapSpoolJob, type SpoolJobResponseDto } from '../../spooler/spooler.dto';
import { SpoolerService } from '../../spooler/spooler.service';
import {
  VEHICLE_ATTACHMENT_DEFAULT_MAX_BYTES,
  VEHICLE_GPX_MAX_BYTES,
  VehicleAttachmentOwner,
} from '../constants/vehicle.constants';
// Request DTOs are value imports: with `import type` the emitted param metadata is `Object` and the global
// ValidationPipe silently skips validation.
import {
  CreateVehicleAccidentDto,
  CreateVehicleDto,
  CreateVehicleFuelEntryDto,
  CreateVehicleLicenceCheckDto,
  CreateVehicleMaintenanceItemDto,
  CreateVehicleMaintenanceRecordDto,
  CreateVehicleTripDto,
  GeocodeReverseQueryDto,
  GeocodeSearchQueryDto,
  ImportVehicleTripGpxDto,
  UpdateVehicleAccidentDto,
  UpdateVehicleDto,
  UpdateVehicleFuelEntryDto,
  UpdateVehicleMaintenanceItemDto,
  UpdateVehicleTripDto,
  VehicleAccidentListQueryDto,
  VehicleAttachmentUploadDto,
  VehicleDriverQueryDto,
  VehicleFuelListQueryDto,
  VehicleLicenceCheckQueryDto,
  VehicleMaintenanceQueryDto,
  VehicleListQueryDto,
  VehicleLogbookRequestDto,
  VehicleOdometerReadingDto,
  VehicleStatisticsQueryDto,
  VehicleTelematicsPositionsDto,
  VehicleTenantBodyDto,
  VehicleTripListQueryDto,
  VehicleViewQueryDto,
  VoidVehicleEntryDto,
  VoidVehicleTripDto,
} from '../dto/vehicle.dto';
import { VehicleAccidentsService, type UploadedVehicleFile } from '../services/vehicle-accidents.service';
import { VehicleDocumentsPdfService } from '../services/vehicle-documents-pdf.service';
import { VehicleFuelService } from '../services/vehicle-fuel.service';
import { VehicleGeocodingService } from '../services/vehicle-geocoding.service';
import { VehicleMaintenanceService } from '../services/vehicle-maintenance.service';
import { VehicleStatisticsService } from '../services/vehicle-statistics.service';
import { VehicleTripsService } from '../services/vehicle-trips.service';
import { VehiclesService } from '../services/vehicles.service';
import { resolveVehicleReadScope, resolveVehicleWriteTenant } from '../utils/vehicle-scope.util';

const UUID = new ParseUUIDPipe({ version: '4' });
const PDF = 'application/pdf';

/** Shared tenant handling: reads in the view scope, writes in (and inside the context of) the write tenant. */
abstract class VehicleControllerBase {
  protected constructor(protected readonly globalViews: TenantsGlobalViewsConfigService) {}

  protected read(viewTenantId?: string | null) {
    return resolveVehicleReadScope(this.globalViews, viewTenantId);
  }

  protected async write<T>(viewTenantId: string | null | undefined, fn: (tenantId: string) => Promise<T>): Promise<T> {
    const tenantId = resolveVehicleWriteTenant(this.globalViews, viewTenantId);

    return await runWithTenantId(tenantId, () => fn(tenantId));
  }

  protected userId(req: RequestWithUser): string | null {
    return getUserFromRequest(req).userId ?? null;
  }
}

/** Fuel / charging entries. Registered before {@link AdminVehiclesController} (static paths before `:id`). */
@Controller('admin/billing/vehicles/fuel-entries')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehicleFuelController extends VehicleControllerBase {
  constructor(
    globalViews: TenantsGlobalViewsConfigService,
    private readonly fuel: VehicleFuelService,
  ) {
    super(globalViews);
  }

  @RequireScopes('vehicles:admin')
  @Get()
  async list(@Query() query: VehicleFuelListQueryDto) {
    return await this.fuel.list(this.read(query.viewTenantId), query);
  }

  @RequireScopes('vehicles:admin')
  @Get(':id')
  async get(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    return await this.fuel.get(this.read(query.viewTenantId), id);
  }

  @RequireScopes('vehicles:admin')
  @Post()
  async create(@Body() dto: CreateVehicleFuelEntryDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) => this.fuel.create(tenantId, this.userId(req), dto));
  }

  @RequireScopes('vehicles:admin')
  @Post(':id/void')
  async void(@Param('id', UUID) id: string, @Body() dto: VoidVehicleEntryDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.fuel.void(tenantId, id, dto.reason));
  }

  @RequireScopes('vehicles:admin')
  @Post(':id')
  async update(@Param('id', UUID) id: string, @Body() dto: UpdateVehicleFuelEntryDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.fuel.update(tenantId, id, dto));
  }
}

/** Maintenance items / records and driver licence checks. */
@Controller('admin/billing/vehicles')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehicleMaintenanceController extends VehicleControllerBase {
  constructor(
    globalViews: TenantsGlobalViewsConfigService,
    private readonly maintenance: VehicleMaintenanceService,
  ) {
    super(globalViews);
  }

  @RequireScopes('vehicles:admin')
  @Get('maintenance/items')
  async listItems(@Query() query: VehicleMaintenanceQueryDto) {
    return await this.maintenance.listItems(this.read(query.viewTenantId), {
      vehicleId: query.vehicleId,
      dueOnly: query.dueOnly === 'true',
      search: query.search,
      limit: query.limit,
      offset: query.offset,
    });
  }

  @RequireScopes('vehicles:admin')
  @Post('maintenance/items')
  async createItem(@Body() dto: CreateVehicleMaintenanceItemDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.maintenance.createItem(tenantId, dto));
  }

  @RequireScopes('vehicles:admin')
  @Post('maintenance/items/:id/complete')
  async completeItem(
    @Param('id', UUID) id: string,
    @Body() dto: CreateVehicleMaintenanceRecordDto,
    @Req() req: RequestWithUser,
  ) {
    return await this.write(dto.viewTenantId, (tenantId) =>
      this.maintenance.recordMaintenance(tenantId, this.userId(req), id, dto),
    );
  }

  @RequireScopes('vehicles:admin')
  @Post('maintenance/items/:id')
  async updateItem(@Param('id', UUID) id: string, @Body() dto: UpdateVehicleMaintenanceItemDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.maintenance.updateItem(tenantId, id, dto));
  }

  @RequireScopes('vehicles:admin')
  @Delete('maintenance/items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteItem(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    await this.write(query.viewTenantId, (tenantId) => this.maintenance.deleteItem(tenantId, id));
  }

  @RequireScopes('vehicles:admin')
  @Get('maintenance/records')
  async listRecords(@Query() query: VehicleMaintenanceQueryDto) {
    return await this.maintenance.listRecords(this.read(query.viewTenantId), {
      vehicleId: query.vehicleId,
      search: query.search,
      limit: query.limit,
      offset: query.offset,
    });
  }

  @RequireScopes('vehicles:admin')
  @Post('maintenance/records')
  async createRecord(@Body() dto: CreateVehicleMaintenanceRecordDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) =>
      this.maintenance.recordMaintenance(tenantId, this.userId(req), null, dto),
    );
  }

  @RequireScopes('vehicles:admin')
  @Delete('maintenance/records/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRecord(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    await this.write(query.viewTenantId, (tenantId) => this.maintenance.deleteRecord(tenantId, id));
  }

  @RequireScopes('vehicles:admin')
  @Get('drivers')
  async drivers(@Query() query: VehicleDriverQueryDto) {
    return await this.maintenance.listDrivers(this.read(query.viewTenantId), query);
  }

  @RequireScopes('vehicles:admin')
  @Get('licence-checks')
  async listChecks(@Query() query: VehicleLicenceCheckQueryDto) {
    return await this.maintenance.listLicenceChecks(this.read(query.viewTenantId), query);
  }

  @RequireScopes('vehicles:admin')
  @Post('licence-checks')
  async createCheck(@Body() dto: CreateVehicleLicenceCheckDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) =>
      this.maintenance.createLicenceCheck(tenantId, this.userId(req), dto),
    );
  }

  @RequireScopes('vehicles:admin')
  @Delete('licence-checks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCheck(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    await this.write(query.viewTenantId, (tenantId) => this.maintenance.deleteLicenceCheck(tenantId, id));
  }
}

/** Accidents and the photos / documents of fleet records. */
@Controller('admin/billing/vehicles')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehicleAccidentsController extends VehicleControllerBase {
  constructor(
    globalViews: TenantsGlobalViewsConfigService,
    private readonly accidents: VehicleAccidentsService,
    private readonly documents: VehicleDocumentsPdfService,
    @Optional() private readonly spooler?: SpoolerService,
  ) {
    super(globalViews);
  }

  @RequireScopes('vehicles:admin')
  @Get('accidents')
  async list(@Query() query: VehicleAccidentListQueryDto) {
    return await this.accidents.list(this.read(query.viewTenantId), query);
  }

  @RequireScopes('vehicles:admin')
  @Post('accidents')
  async create(@Body() dto: CreateVehicleAccidentDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) => this.accidents.create(tenantId, this.userId(req), dto));
  }

  /** Direct PDF (API / PAT clients; not archived). The console uses the spooled, archived variant. */
  @RequireScopes('vehicles:admin')
  @Get('accidents/:id/report')
  async report(
    @Param('id', UUID) id: string,
    @Query() query: VehicleViewQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { content, fileName } = await this.documents.accidentReportPdf(this.read(query.viewTenantId), id);

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

    return new StreamableFile(content, { type: PDF });
  }

  /** Spools the accident report PDF (console); the file is downloaded from the spooler once the job completed. */
  @RequireScopes('vehicles:admin', 'spooler:admin')
  @Post('accidents/:id/report/spool')
  @HttpCode(202)
  async spoolReport(
    @Param('id', UUID) id: string,
    @Body() dto: VehicleTenantBodyDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    const scope = this.read(dto.viewTenantId);
    const accident = await this.accidents.findInScope(scope, id);

    return mapSpoolJob(
      await this.requireSpooler().create({
        kind: SpoolJobKind.VEHICLE_ACCIDENT_REPORT,
        outputTarget: SpoolOutputTarget.DOWNLOAD,
        title: `Accident report ${accident.accidentNumber}`,
        payload: { accidentId: accident.id, tenantFilter: scope.tenantFilter },
        createdByUserId: this.userId(req),
      }),
    );
  }

  @RequireScopes('vehicles:admin')
  @Get('accidents/:id')
  async get(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    return await this.accidents.get(this.read(query.viewTenantId), id);
  }

  @RequireScopes('vehicles:admin')
  @Post('accidents/:id')
  async update(@Param('id', UUID) id: string, @Body() dto: UpdateVehicleAccidentDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.accidents.update(tenantId, id, dto));
  }

  @RequireScopes('vehicles:admin')
  @Delete('accidents/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    await this.write(query.viewTenantId, (tenantId) => this.accidents.delete(tenantId, id));
  }

  /** Spools a stored photo / document (console downloads go through the spooler). */
  @RequireScopes('vehicles:admin', 'spooler:admin')
  @Post('attachments/:id/spool')
  @HttpCode(202)
  async spoolAttachment(
    @Param('id', UUID) id: string,
    @Body() dto: VehicleTenantBodyDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    const scope = this.read(dto.viewTenantId);
    const { meta } = await this.accidents.attachmentMeta(scope, id);

    return mapSpoolJob(
      await this.requireSpooler().create({
        kind: SpoolJobKind.VEHICLE_ATTACHMENT,
        outputTarget: SpoolOutputTarget.DOWNLOAD,
        title: `Fleet file ${meta.fileName}`,
        payload: { attachmentId: id, tenantFilter: scope.tenantFilter },
        createdByUserId: this.userId(req),
      }),
    );
  }

  /**
   * In-app photo preview (JPEG, PNG, WebP only): shown inside the console, not a document download, so it bypasses the
   * spooler. Always served as an attachment with the detected type and `nosniff`.
   */
  @RequireScopes('vehicles:admin')
  @Get('attachments/:id/preview')
  async preview(
    @Param('id', UUID) id: string,
    @Query() query: VehicleViewQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { meta, buffer } = await this.accidents.preview(this.read(query.viewTenantId), id);

    res.setHeader('Content-Disposition', 'attachment; filename="preview"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');

    return new StreamableFile(buffer, { type: meta.contentType });
  }

  /** Direct download (API / PAT clients; the console uses the spooled variant). */
  @RequireScopes('vehicles:admin')
  @Get('attachments/:id/download')
  async download(
    @Param('id', UUID) id: string,
    @Query() query: VehicleViewQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { meta, buffer } = await this.accidents.download(this.read(query.viewTenantId), id);

    // Always a download with the detected type (never rendered inline on the API origin).
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(meta.fileName)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return new StreamableFile(buffer, { type: meta.contentType });
  }

  @RequireScopes('vehicles:admin')
  @Get('attachments/:ownerType/:ownerId')
  async listAttachments(
    @Param('ownerType', new ParseEnumPipe(VehicleAttachmentOwner)) ownerType: VehicleAttachmentOwner,
    @Param('ownerId', UUID) ownerId: string,
    @Query() query: VehicleViewQueryDto,
  ) {
    return await this.accidents.listAttachments(this.read(query.viewTenantId), ownerType, ownerId);
  }

  @RequireScopes('vehicles:admin')
  @Post('attachments/:ownerType/:ownerId')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: VEHICLE_ATTACHMENT_DEFAULT_MAX_BYTES * 2, files: 1 } }),
  )
  async upload(
    @Param('ownerType', new ParseEnumPipe(VehicleAttachmentOwner)) ownerType: VehicleAttachmentOwner,
    @Param('ownerId', UUID) ownerId: string,
    @UploadedFile() file: UploadedVehicleFile | undefined,
    @Body() dto: VehicleAttachmentUploadDto,
    @Req() req: RequestWithUser,
    @Query('viewTenantId') viewTenantId?: string,
  ) {
    return await this.write(viewTenantId ?? dto.viewTenantId, (tenantId) =>
      this.accidents.upload(tenantId, this.userId(req), ownerType, ownerId, file, dto.caption),
    );
  }

  @RequireScopes('vehicles:admin')
  @Delete('attachments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAttachment(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    await this.write(query.viewTenantId, (tenantId) => this.accidents.deleteAttachment(tenantId, id));
  }

  private requireSpooler(): SpoolerService {
    if (!this.spooler) {
      throw new BadRequestException('The spooler is not available');
    }

    return this.spooler;
  }
}

/** Map configuration and geocoding (proxied Nominatim). */
@Controller('admin/billing/vehicles/geo')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehicleGeoController {
  constructor(private readonly geocoding: VehicleGeocodingService) {}

  @RequireScopes('vehicle_trips:admin')
  @Get('config')
  config() {
    return this.geocoding.mapConfig();
  }

  @RequireScopes('vehicle_trips:admin')
  @Get('search')
  async search(@Query() query: GeocodeSearchQueryDto) {
    return await this.geocoding.search(query.q, query.lang);
  }

  @RequireScopes('vehicle_trips:admin')
  @Get('reverse')
  async reverse(@Query() query: GeocodeReverseQueryDto) {
    return await this.geocoding.reverse(query.lat, query.lon, query.lang);
  }
}

/** Vehicle master data, summary, statistics and the logbook PDF. */
@Controller('admin/billing/vehicles')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehiclesController extends VehicleControllerBase {
  constructor(
    globalViews: TenantsGlobalViewsConfigService,
    private readonly vehicles: VehiclesService,
    private readonly statistics: VehicleStatisticsService,
    private readonly documents: VehicleDocumentsPdfService,
    @Optional() private readonly spooler?: SpoolerService,
  ) {
    super(globalViews);
  }

  @RequireScopes('vehicles:admin')
  @Get()
  async list(@Query() query: VehicleListQueryDto) {
    return await this.vehicles.list(this.read(query.viewTenantId), query);
  }

  @RequireScopes('vehicles:admin')
  @Get('summary')
  async summary(@Query() query: VehicleViewQueryDto) {
    return await this.vehicles.summary(this.read(query.viewTenantId));
  }

  @RequireScopes('vehicles:admin')
  @Get('statistics')
  async stats(@Query() query: VehicleStatisticsQueryDto, @Req() req: RequestWithUser) {
    // Driver time at internal cost (employee cost rates) only for admins.
    return await this.statistics.statistics(
      this.read(query.viewTenantId),
      query,
      canSeeInternalCosts(getUserFromRequest(req)),
    );
  }

  @RequireScopes('vehicles:admin')
  @Post()
  async create(@Body() dto: CreateVehicleDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.vehicles.create(tenantId, dto));
  }

  /** Direct PDF (API / PAT clients; not archived). The console uses the spooled, archived variant. */
  @RequireScopes('vehicle_trips:admin')
  @Get(':id/logbook')
  async logbook(
    @Param('id', UUID) id: string,
    @Query() query: VehicleLogbookRequestDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { content, fileName } = await this.documents.logbookPdf(this.read(query.viewTenantId), id, query.year);

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

    return new StreamableFile(content, { type: PDF });
  }

  /** Spools the yearly logbook PDF (console). */
  @RequireScopes('vehicle_trips:admin', 'spooler:admin')
  @Post(':id/logbook/spool')
  @HttpCode(202)
  async spoolLogbook(
    @Param('id', UUID) id: string,
    @Body() dto: VehicleLogbookRequestDto,
    @Req() req: RequestWithUser,
  ): Promise<SpoolJobResponseDto> {
    const scope = this.read(dto.viewTenantId);
    const vehicle = await this.vehicles.findInScope(scope, id);

    if (!this.spooler) {
      throw new BadRequestException('The spooler is not available');
    }

    return mapSpoolJob(
      await this.spooler.create({
        kind: SpoolJobKind.VEHICLE_LOGBOOK,
        outputTarget: SpoolOutputTarget.DOWNLOAD,
        title: `Logbook ${vehicle.licensePlate} ${dto.year}`,
        payload: { vehicleId: vehicle.id, year: dto.year, tenantFilter: scope.tenantFilter },
        createdByUserId: this.userId(req),
      }),
    );
  }

  @RequireScopes('vehicles:admin')
  @Post(':id/odometer')
  async odometer(@Param('id', UUID) id: string, @Body() dto: VehicleOdometerReadingDto) {
    return await this.write(dto.viewTenantId, (tenantId) =>
      this.vehicles.manualOdometer(tenantId, id, dto.odometerKm, dto.readAt),
    );
  }

  @RequireScopes('vehicles:admin')
  @Get(':id')
  async get(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    return await this.vehicles.get(this.read(query.viewTenantId), id);
  }

  @RequireScopes('vehicles:admin')
  @Post(':id')
  async update(@Param('id', UUID) id: string, @Body() dto: UpdateVehicleDto) {
    return await this.write(dto.viewTenantId, (tenantId) => this.vehicles.update(tenantId, id, dto));
  }

  @RequireScopes('vehicles:admin')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    await this.write(query.viewTenantId, (tenantId) => this.vehicles.delete(tenantId, id));
  }
}

/** The logbook: trips, revisions, tracks, GPX import. */
@Controller('admin/billing/vehicle-trips')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehicleTripsController extends VehicleControllerBase {
  constructor(
    globalViews: TenantsGlobalViewsConfigService,
    private readonly trips: VehicleTripsService,
  ) {
    super(globalViews);
  }

  @RequireScopes('vehicle_trips:admin')
  @Get()
  async list(@Query() query: VehicleTripListQueryDto) {
    return await this.trips.list(this.read(query.viewTenantId), query);
  }

  @RequireScopes('vehicle_trips:admin')
  @Post()
  async create(@Body() dto: CreateVehicleTripDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) => this.trips.create(tenantId, this.userId(req), dto));
  }

  @RequireScopes('vehicle_trips:admin')
  @Post('import-gpx')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VEHICLE_GPX_MAX_BYTES, files: 1 } }))
  async importGpx(
    @UploadedFile() file: UploadedVehicleFile | undefined,
    @Body() dto: ImportVehicleTripGpxDto,
    @Req() req: RequestWithUser,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('A GPX file is required');
    }

    return await this.write(dto.viewTenantId, (tenantId) =>
      this.trips.importGpx(tenantId, this.userId(req), dto, file.buffer as Buffer),
    );
  }

  @RequireScopes('vehicle_trips:admin')
  @Get(':id')
  async get(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    return await this.trips.get(this.read(query.viewTenantId), id);
  }

  @RequireScopes('vehicle_trips:admin')
  @Get(':id/revisions')
  async revisions(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    return await this.trips.revisions(this.read(query.viewTenantId), id);
  }

  @RequireScopes('vehicle_trips:admin')
  @Get(':id/track')
  async track(@Param('id', UUID) id: string, @Query() query: VehicleViewQueryDto) {
    return await this.trips.track(this.read(query.viewTenantId), id);
  }

  @RequireScopes('vehicle_trips:admin')
  @Post(':id/track')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VEHICLE_GPX_MAX_BYTES, files: 1 } }))
  async attachTrack(
    @Param('id', UUID) id: string,
    @UploadedFile() file: UploadedVehicleFile | undefined,
    @Body() dto: VehicleTenantBodyDto,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('A GPX file is required');
    }

    return await this.write(dto.viewTenantId, (tenantId) => this.trips.attachGpx(tenantId, id, file.buffer as Buffer));
  }

  @RequireScopes('vehicle_trips:admin')
  @Post(':id/void')
  async void(@Param('id', UUID) id: string, @Body() dto: VoidVehicleTripDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) =>
      this.trips.void(tenantId, this.userId(req), id, dto.reason),
    );
  }

  @RequireScopes('vehicle_trips:admin')
  @Post(':id')
  async update(@Param('id', UUID) id: string, @Body() dto: UpdateVehicleTripDto, @Req() req: RequestWithUser) {
    return await this.write(dto.viewTenantId, (tenantId) => this.trips.update(tenantId, this.userId(req), id, dto));
  }
}

/**
 * Telematics ingest (positions and odometer readings of a vehicle). Own scope so telematics tokens cannot read or
 * change the logbook.
 */
@Controller('admin/billing/vehicle-telematics')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
export class AdminVehicleTelematicsController extends VehicleControllerBase {
  constructor(
    globalViews: TenantsGlobalViewsConfigService,
    private readonly vehicles: VehiclesService,
    private readonly trips: VehicleTripsService,
  ) {
    super(globalViews);
  }

  @RequireScopes('vehicle_telematics:admin')
  @Post('positions')
  async positions(@Body() dto: VehicleTelematicsPositionsDto) {
    if (!dto.vehicleId && !dto.vin && !dto.licensePlate) {
      throw new BadRequestException('Identify the vehicle by vehicleId, vin or licensePlate');
    }

    return await this.write(dto.viewTenantId, async (tenantId) => {
      const vehicle = await this.vehicles.resolveForTenant(tenantId, dto);

      return { vehicleId: vehicle.id, ...(await this.trips.ingestPositions(tenantId, vehicle, dto.positions)) };
    });
  }
}
