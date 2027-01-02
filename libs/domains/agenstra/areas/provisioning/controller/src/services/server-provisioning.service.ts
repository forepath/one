import { PROVIDER_NOTICES, type ProviderNoticesApi } from '@agenstra/notifications-api';
import type { NewServer, ProvisionedWorkspace } from '@agenstra/provisioning-api';
import {
  WORKSPACE_ADMINISTRATION,
  type WorkspaceAdministrationApi,
  type WorkspaceCaller,
} from '@agenstra/workspaces-api';
import type { ProviderNotifySink } from '@forepath/agenstra/backend/util-contributor-host';
import { AuthenticationType } from '@forepath/identity/backend';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { PROVISIONING_SETTINGS } from '../constants/provisioning.settings';
import { ProvisioningReferencesRepository } from '../repositories/provisioning-references.repository';
import { createSetupScript } from '../templates/agent-manager-setup.template';
import { listAgentManagerVariables } from '../utils/agent-manager-variables.utils';
import { createApiKey } from '../utils/api-keys.utils';

import { ServerListenersService } from './server-listeners.service';
import { ServerProvidersService } from './server-providers.service';

/** Orders a server with an agent manager and creates the workspace for it. */
@Injectable()
export class ServerProvisioningService {
  private readonly logger = new Logger(ServerProvisioningService.name);

  constructor(
    private readonly providers: ServerProvidersService,
    private readonly references: ProvisioningReferencesRepository,
    private readonly listeners: ServerListenersService,
    @Inject(WORKSPACE_ADMINISTRATION) private readonly workspaces: WorkspaceAdministrationApi,
    @Inject(PROVIDER_NOTICES) private readonly notices: ProviderNoticesApi<ProviderNotifySink>,
    @Inject(PROVISIONING_SETTINGS.token) private readonly settings: SettingsOf<typeof PROVISIONING_SETTINGS>,
  ) {}

  /** Waits until the server runs, which can take minutes. */
  async provision(order: NewServer, caller: WorkspaceCaller): Promise<ProvisionedWorkspace> {
    const { providerType, name } = order;
    const provider = this.providers.getOffered(providerType);
    const usesApiKey = order.authenticationType === AuthenticationType.API_KEY;
    const apiKey = usesApiKey ? order.apiKey || createApiKey() : undefined;
    const script = createSetupScript(listAgentManagerVariables({ ...order, apiKey }, this.settings.oidcIssuer));

    this.logger.log(`Provisioning server via ${providerType} provider...`);

    const server = await provider.provisionServer({
      serverType: order.serverType,
      name,
      description: order.description,
      location: order.location,
      userData: Buffer.from(script).toString('base64'),
      // No workspace exists yet, so notices reach the staff
      notify: this.notices.createSink(provider.getType()),
    });

    this.logger.log(`Server provisioned: ${server.serverId} at ${server.endpoint}`);

    const workspace = await this.workspaces.create(
      {
        name,
        description: order.description || `Provisioned via ${providerType}`,
        endpoint: server.endpoint,
        authenticationType: order.authenticationType,
        apiKey,
        oidcClientId: order.oidcClientId,
        oidcClientSecret: order.oidcClientSecret,
        oidcIssuer: order.oidcIssuer,
        oidcScope: order.oidcScope,
      },
      caller,
    );
    const details = {
      providerType,
      serverId: server.serverId,
      serverName: server.name,
      publicIp: server.publicIp,
      privateIp: server.privateIp,
    };
    const reference = await this.references.create({
      ...details,
      clientId: workspace.id,
      providerMetadata: JSON.stringify(server.metadata || {}),
    });

    this.listeners.announceCreated(reference, caller.userId);
    // Consoles that loaded the workspace right after it was saved do not know about its server yet
    this.workspaces.announceChange(workspace.id);
    this.logger.log(`Created provisioning reference ${reference.id} for client ${workspace.id}`);

    return { ...workspace, isAutoProvisioned: true, ...details, serverStatus: server.status };
  }
}
