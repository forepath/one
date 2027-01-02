import {
  AGENSTRA_EVENTS,
  type AgenstraEventsApi,
  PROVIDER_NOTICES,
  type ProviderNoticesApi,
} from '@agenstra/notifications-api';
import type { ProvisionedServerRecord, ProvisioningEventType, ServerInformation } from '@agenstra/provisioning-api';
import { WORKSPACE_ADMINISTRATION, type WorkspaceAdministrationApi } from '@agenstra/workspaces-api';
import type { ProviderNotifySink } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { ProvisioningReferencesRepository } from '../repositories/provisioning-references.repository';
import type { DeprovisionFailure } from '../types/provisioning-events.types';
import { toDeprovisionFailedEvent } from '../utils/provisioning-events.utils';

import { ServerListenersService } from './server-listeners.service';
import { ServerProvidersService } from './server-providers.service';

/** The servers of existing workspaces. */
@Injectable()
export class ProvisionedServersService {
  private readonly logger = new Logger(ProvisionedServersService.name);

  constructor(
    private readonly references: ProvisioningReferencesRepository,
    private readonly providers: ServerProvidersService,
    private readonly listeners: ServerListenersService,
    @Inject(WORKSPACE_ADMINISTRATION) private readonly workspaces: WorkspaceAdministrationApi,
    @Inject(AGENSTRA_EVENTS) private readonly events: AgenstraEventsApi<ProvisioningEventType>,
    @Inject(PROVIDER_NOTICES) private readonly notices: ProviderNoticesApi<ProviderNotifySink>,
  ) {}

  async findByWorkspace(workspaceId: string): Promise<ProvisionedServerRecord | null> {
    return await this.references.findByClientId(workspaceId);
  }

  /** Asks the cloud and stores the answer. Throws `NotFoundException` for a workspace without a server. */
  async getInformation(workspaceId: string): Promise<ServerInformation> {
    const reference = await this.findByWorkspace(workspaceId);

    if (!reference) throw new NotFoundException(`No provisioning reference found for client ${workspaceId}`);

    const { providerType } = reference;
    const provider = this.providers.findByType(providerType);

    if (!provider) {
      return {
        serverId: reference.serverId,
        serverName: reference.serverName,
        publicIp: reference.publicIp || undefined,
        privateIp: reference.privateIp || undefined,
        providerType,
      };
    }

    const {
      serverId,
      name: serverName,
      publicIp,
      privateIp,
      status,
    } = await provider.getServerInfo(reference.serverId);

    await this.references.update(reference.id, { publicIp, privateIp, serverName });

    return { serverId, serverName, publicIp, privateIp, serverStatus: status, providerType };
  }

  /** Throws `BadRequestException` for a workspace without a server. */
  async removeByWorkspace(workspaceId: string, userId?: string): Promise<void> {
    const reference = await this.findByWorkspace(workspaceId);

    if (!reference) throw new BadRequestException(`No provisioning reference found for client ${workspaceId}`);

    await this.remove(reference, userId);
  }

  /** Deletes the server and its workspace. The workspace also goes when the cloud does not answer. */
  async remove(reference: ProvisionedServerRecord, userId?: string): Promise<void> {
    this.listeners.announceRemoved(reference, userId);
    await this.deleteServer(reference);
    // The caller has checked the access. The database deletes the reference together with the workspace
    await this.workspaces.remove(reference.clientId, { isApiKeyAuth: true });
  }

  private async deleteServer(reference: ProvisionedServerRecord): Promise<void> {
    const { providerType, serverId } = reference;
    const provider = this.providers.findByType(providerType);

    if (!provider) {
      this.logger.warn(
        `Provider type '${providerType}' is not available. Skipping server deletion, but will delete client and reference.`,
      );
      this.reportLeftServer(reference, 'provider_unavailable');

      return;
    }

    try {
      // The workspace is deleted right after, so notices reach the staff
      await provider.deleteServer(serverId, { notify: this.notices.createSink(provider.getType()) });
      this.logger.log(`Deleted server ${serverId} from ${providerType}`);
    } catch (error) {
      this.logger.error(`Failed to delete server from provider: ${(error as Error).message}`);
      this.reportLeftServer(reference, 'delete_failed');
    }
  }

  /** It may still run and cost money. What the cloud has answered is never part of the event. */
  private reportLeftServer(
    { clientId, providerType, serverId }: ProvisionedServerRecord,
    reason: DeprovisionFailure['reason'],
  ): void {
    this.events.publish(
      'client.deprovision_failed',
      toDeprovisionFailedEvent({ clientId, providerType, serverId, reason }),
    );
  }
}
