import type { EmployeeProfileResponse } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { RequireScopes, UserRole, UsersRoles } from '@forepath/shared/backend/util-access';
import { BadRequestException, Controller, Get, Req } from '@nestjs/common';

import { EmployeeProfilesService } from '../services/employee-profiles.service';

/**
 * Own employee profile of an admin or manager (read-only: profiles are maintained by admins under Employees).
 * The console shows its number in admin mode, where user mode shows the customer number.
 */
@Controller('employee-profile')
@UsersRoles(UserRole.ADMIN, UserRole.MANAGER)
@RequireScopes('employee_profile:admin')
export class EmployeeProfileController {
  constructor(private readonly employeeProfilesService: EmployeeProfilesService) {}

  @Get()
  async get(@Req() req?: RequestWithUser): Promise<EmployeeProfileResponse<Date> | null> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.employeeProfilesService.findOwn(userInfo.userId);
  }
}
