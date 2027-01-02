import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import type { ClientEventType, WorkspaceAdministrationApi } from '@agenstra/workspaces-api';
import { AuthenticationType, type ClientEntity } from '@forepath/identity/backend';
import type { UserInfoFromRequest } from '@forepath/shared/backend/util-access';
import { LiveService } from '@forepath/shared/backend/util-live';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import { WORKSPACES_LIVE } from '../constants/workspaces-live.constants';
import type { ClientResponseDto } from '../dto/client-response.dto';
import type { CreateClientResponseDto } from '../dto/create-client-response.dto';
import type { CreateClientDto } from '../dto/create-client.dto';
import type { UpdateClientDto } from '../dto/update-client.dto';
import { ClientsRepository } from '../repositories/clients.repository';
import { toWorkspaceRecord } from '../utils/workspace-records.utils';
import { toClientEvent } from '../utils/workspaces-events.utils';

import { WorkspaceAccessService } from './workspace-access.service';
import { WorkspaceAnswersService } from './workspace-answers.service';
import { WorkspaceCredentialsService } from './workspace-credentials.service';
import { WorkspaceHooksService } from './workspace-hooks.service';

/** Creates, changes and removes workspaces, and tells everybody about it. */
@Injectable()
export class WorkspaceChangesService implements WorkspaceAdministrationApi {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly access: WorkspaceAccessService,
    private readonly answers: WorkspaceAnswersService,
    private readonly credentials: WorkspaceCredentialsService,
    private readonly hooks: WorkspaceHooksService,
    @Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi<ClientEventType>,
    private readonly live: LiveService,
  ) {}

  async create(dto: CreateClientDto, caller: UserInfoFromRequest): Promise<CreateClientResponseDto> {
    await this.assertNameIsFree(dto.name);

    const credentials = await this.credentials.prepareNew(dto);
    const client = await this.clients.create({
      name: dto.name,
      description: dto.description,
      endpoint: dto.endpoint,
      authenticationType: dto.authenticationType,
      ...credentials,
      userId: caller.userId,
    });
    const answer = await this.answers.describe(client, caller);

    this.hooks.announceCreated(toWorkspaceRecord(client), caller.userId);
    this.events.publish('client.created', toClientEvent(client));

    return { ...answer, apiKey: credentials.apiKey };
  }

  async update(id: string, dto: UpdateClientDto, caller: UserInfoFromRequest): Promise<ClientResponseDto> {
    await this.access.assertMayChange(id, caller);

    if (dto.name) await this.assertNameIsFree(dto.name, id);

    const before = await this.clients.findById(id);
    const changes: Partial<ClientEntity> = {
      name: dto.name,
      description: dto.description,
      endpoint: dto.endpoint,
      authenticationType: dto.authenticationType,
      ...(await this.credentials.prepareChange(dto, before)),
    };

    this.credentials.forgetTokensAfterChange(dto, before);

    const client = await this.clients.update(
      id,
      Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)),
    );

    this.hooks.announceUpdated(toWorkspaceRecord(client), caller.userId);
    this.events.publish('client.updated', toClientEvent(client));

    return (await this.answers.describeWithHost([client], caller))[0];
  }

  /** Removes the server of the workspace too, if the application has ordered it. */
  async removeWithServer(id: string, caller: UserInfoFromRequest): Promise<void> {
    if (!(await this.hooks.removeByOwner(id))) await this.remove(id, caller);
  }

  async remove(id: string, caller: UserInfoFromRequest): Promise<void> {
    const client = await this.clients.getById(id);

    await this.access.assertMayChange(id, caller);

    if (client.authenticationType === AuthenticationType.OIDC) this.credentials.forgetTokens(client);

    const readers = await this.clients.listReaders([id]);

    this.hooks.announceRemoved(toWorkspaceRecord(client), caller.userId);
    this.events.publish('client.deleted', toClientEvent(client));
    await this.clients.delete(id);
    // Afterwards nobody can look up who could see it
    this.live.changed(WORKSPACES_LIVE, { id, action: 'deleted', userIds: readers.get(id) ?? [] });
  }

  announceChange(id: string): void {
    this.live.changed(WORKSPACES_LIVE, { id, action: 'updated' });
  }

  private async assertNameIsFree(name: string, ownId?: string): Promise<void> {
    const existing = await this.clients.findByName(name);

    if (existing && existing.id !== ownId) throw new BadRequestException(`Client with name '${name}' already exists`);
  }
}
