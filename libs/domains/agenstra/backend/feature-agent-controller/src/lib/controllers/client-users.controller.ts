import {
  AddClientUserDto,
  checkClientAccess,
  ClientUserResponseDto,
  ClientUsersRepository,
  ClientUsersService,
  getUserFromRequest,
  type RequestWithUser,
  RequireScopes,
  SignedIn,
  UserRole,
} from '@forepath/identity/backend';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';

import { ClientsRepository } from '../repositories/clients.repository';

/** Who may use a workspace. */
@SignedIn()
@Controller('clients')
export class ClientUsersController {
  constructor(
    private readonly clientUsersService: ClientUsersService,
    private readonly clientsRepository: ClientsRepository,
    private readonly clientUsersRepository: ClientUsersRepository,
  ) {}

  /**
   * Get all users associated with a client.
   * Only accessible if the user has access to the client.
   * @param id - The UUID of the client
   * @param req - The request object
   * @returns Array of client-user relationships
   */
  @Get(':id/users')
  @RequireScopes('clients:read')
  async getClientUsers(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req?: RequestWithUser,
  ): Promise<ClientUserResponseDto[]> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const access = await checkClientAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      id,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );

    if (!access.hasAccess) {
      throw new ForbiddenException('You do not have access to this client');
    }

    return await this.clientUsersService.getClientUsers(id);
  }

  /**
   * Add a user to a client by email address.
   * Only accessible if the user has permission to add users to the client.
   * @param id - The UUID of the client
   * @param addClientUserDto - Data transfer object containing email and role
   * @param req - The request object
   * @returns The created client-user relationship
   */
  @Post(':id/users')
  @HttpCode(HttpStatus.CREATED)
  @RequireScopes('clients:write')
  async addClientUser(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() addClientUserDto: AddClientUserDto,
    @Req() req?: RequestWithUser,
  ): Promise<ClientUserResponseDto> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const access = await checkClientAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      id,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );

    if (!access.hasAccess) {
      throw new ForbiddenException('You do not have access to this client');
    }

    const client = await this.clientsRepository.findByIdOrThrow(id);
    const isClientCreator = client.userId === userInfo.userId;

    return await this.clientUsersService.addUserToClient(
      id,
      addClientUserDto,
      userInfo.userId || '',
      userInfo.userRole || UserRole.USER,
      isClientCreator,
      access.clientUserRole,
      { amr: userInfo.amr },
    );
  }

  /**
   * Remove a user from a client.
   * Only accessible if the user has permission to remove users from the client.
   * @param id - The UUID of the client
   * @param relationshipId - The UUID of the client-user relationship to remove
   * @param req - The request object
   */
  @Delete(':id/users/:relationshipId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScopes('clients:write')
  async removeClientUser(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Param('relationshipId', new ParseUUIDPipe({ version: '4' })) relationshipId: string,
    @Req() req?: RequestWithUser,
  ): Promise<void> {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));
    const access = await checkClientAccess(
      this.clientsRepository,
      this.clientUsersRepository,
      id,
      userInfo.userId,
      userInfo.userRole,
      userInfo.isApiKeyAuth,
      { amr: userInfo.amr },
    );

    if (!access.hasAccess) {
      throw new ForbiddenException('You do not have access to this client');
    }

    const client = await this.clientsRepository.findByIdOrThrow(id);
    const isClientCreator = client.userId === userInfo.userId;

    await this.clientUsersService.removeUserFromClient(
      id,
      relationshipId,
      userInfo.userId || '',
      userInfo.userRole || UserRole.USER,
      isClientCreator,
      access.clientUserRole,
      { amr: userInfo.amr },
    );
  }
}
