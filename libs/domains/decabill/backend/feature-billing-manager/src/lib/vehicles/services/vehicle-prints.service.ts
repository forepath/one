import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';

import type { VehicleViewScope } from '../utils/vehicle-scope.util';

import { VehicleAccidentsService } from './vehicle-accidents.service';
import { VehiclesService } from './vehicles.service';

/** Creates jobs that print and hand out files of vehicles, for the tenants that the request may see. */
@Injectable()
export class VehiclePrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly vehicles: VehiclesService,
    private readonly accidents: VehicleAccidentsService,
  ) {}

  async printLogbook(
    scope: VehicleViewScope,
    vehicleId: string,
    year: number,
    adminUserId: string | null,
  ): Promise<SpoolJob> {
    const { id, licensePlate } = await this.vehicles.findInScope(scope, vehicleId);
    const title = `Logbook ${licensePlate} ${year}`;

    return await this.create(SpoolJobKind.VEHICLE_LOGBOOK, title, scope, { vehicleId: id, year }, adminUserId);
  }

  async printAccidentReport(
    scope: VehicleViewScope,
    accidentId: string,
    adminUserId: string | null,
  ): Promise<SpoolJob> {
    const { id, accidentNumber } = await this.accidents.findInScope(scope, accidentId);
    const title = `Accident report ${accidentNumber}`;

    return await this.create(SpoolJobKind.VEHICLE_ACCIDENT_REPORT, title, scope, { accidentId: id }, adminUserId);
  }

  async printAttachment(scope: VehicleViewScope, attachmentId: string, adminUserId: string | null): Promise<SpoolJob> {
    const { meta } = await this.accidents.attachmentMeta(scope, attachmentId);
    const title = `Fleet file ${meta.fileName}`;

    return await this.create(SpoolJobKind.VEHICLE_ATTACHMENT, title, scope, { attachmentId }, adminUserId);
  }

  private async create(
    kind: SpoolJobKind,
    title: string,
    { tenantFilter }: VehicleViewScope,
    input: Record<string, unknown>,
    adminUserId: string | null,
  ): Promise<SpoolJob> {
    return await this.output.createJob({
      kind,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title,
      payload: { ...input, tenantFilter },
      createdByUserId: adminUserId,
    });
  }
}
