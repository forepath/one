import { getAuthenticatedUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, SignedIn } from '@forepath/identity/backend';
import { Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Query, Req } from '@nestjs/common';

import { ProjectsRepository } from '../../projects/repositories/projects.repository';
import { ensureProjectReadable } from '../../projects/utils/project-access.utils';
import type { PaginatedVehicleResponseDto, ProjectTripResponseDto } from '../dto/vehicle.dto';
import { VehicleTripsService } from '../services/vehicle-trips.service';

/**
 * Business trips (travel) of a project, read-only: the assigned customer and admins. Customers see date, times,
 * distance, start and destination, purpose and the licence plate; never the driver or a recorded track.
 */
@SignedIn()
@Controller('projects/:projectId/trips')
export class ProjectTripsController {
  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly trips: VehicleTripsService,
  ) {}

  @RequireScopes('vehicle_trips:read')
  @Get()
  async list(
    @Param('projectId', new ParseUUIDPipe({ version: '4' })) projectId: string,
    @Req() req: RequestWithUser,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
    @Query('offset', new ParseIntPipe({ optional: true })) offset?: number,
  ): Promise<PaginatedVehicleResponseDto<ProjectTripResponseDto>> {
    // Tenant-filtered lookup: projects of other tenants are not found.
    const project = await this.projectsRepository.findByIdOrThrow(projectId);

    ensureProjectReadable(getAuthenticatedUserFromRequest(req), project, 'vehicle_trips:admin');

    return await this.trips.listForProject(
      project.id,
      Math.min(Math.max(limit ?? 10, 1), 100),
      Math.max(offset ?? 0, 0),
    );
  }
}
