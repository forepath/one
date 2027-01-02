import {
  AddClientUserDto,
  type ClientAccessResult,
  type ClientUserResponseDto,
  ClientUsersService,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
  UserRole,
} from '@forepath/identity/backend';
import type { UserInfoFromRequest } from '@forepath/shared/backend/util-access';
import { Unprotected } from '@forepath/shared/backend/util-versions';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';

import { WorkspaceAccessService } from '../services/workspace-access.service';
import { WorkspacesService } from '../services/workspaces.service';

interface MemberManager {
  readonly caller: UserInfoFromRequest;
  readonly access: ClientAccessResult;
  /** Asked for everybody: `access` leaves it out for administrators. */
  readonly isCreator: boolean;
}

/** Who may use a workspace. */
@SignedIn()
@Controller('clients')
export class ClientUsersController {
  constructor(
    private readonly members: ClientUsersService,
    private readonly access: WorkspaceAccessService,
    private readonly workspaces: WorkspacesService,
  ) {}

  @Get(':id/users')
  @RequireScopes('clients:read')
  async getClientUsers(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientUserResponseDto[]> {
    await this.access.ensureReadAccess(id, req);

    return await this.members.getClientUsers(id);
  }

  /** The user is found by the email address. The service checks who may give which role. */
  @Post(':id/users')
  @Unprotected('Only adds a user')
  @HttpCode(HttpStatus.CREATED)
  @RequireScopes('clients:write')
  async addClientUser(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() addClientUserDto: AddClientUserDto,
    @Req() req?: RequestWithUser,
  ): Promise<ClientUserResponseDto> {
    const { caller, access, isCreator } = await this.getManager(id, req);

    return await this.members.addUserToClient(
      id,
      addClientUserDto,
      caller.userId || '',
      caller.userRole || UserRole.USER,
      isCreator,
      access.clientUserRole,
      { amr: caller.amr },
    );
  }

  @Delete(':id/users/:relationshipId')
  @Unprotected('Takes the access away whatever the role is')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async removeClientUser(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('relationshipId', new ParseUUIDPipe({ version: '4' })) relationshipId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const { caller, access, isCreator } = await this.getManager(id, req);

    await this.members.removeUserFromClient(
      id,
      relationshipId,
      caller.userId || '',
      caller.userRole || UserRole.USER,
      isCreator,
      access.clientUserRole,
      { amr: caller.amr },
    );
  }

  private async getManager(id: string, req: RequestWithUser | undefined): Promise<MemberManager> {
    const caller = this.access.getCaller(req);
    const access = await this.access.getAccess(id, caller);
    const { userId } = await this.workspaces.getById(id);

    return { caller, access, isCreator: userId === caller.userId };
  }
}
