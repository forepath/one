import { AuthenticationType, type ClientEntity, describeMtlsClientCertificate } from '@forepath/identity/backend';
import type { UserInfoFromRequest } from '@forepath/shared/backend/util-access';
import { Injectable } from '@nestjs/common';

import { WORKSPACE_ENTRY_VERSION } from '../constants/workspace-versions.constants';
import type { ClientResponseDto } from '../dto/client-response.dto';
import { ClientsRepository } from '../repositories/clients.repository';
import { normalizeClientEndpoint } from '../utils/client-endpoint-security.utils';

import { IsolationSummariesService } from './isolation-summaries.service';
import { WorkspaceAccessService } from './workspace-access.service';
import { WorkspaceHooksService } from './workspace-hooks.service';
import { WorkspaceHostService } from './workspace-host.service';

/** Puts together what a caller gets to see of a workspace. */
@Injectable()
export class WorkspaceAnswersService {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly access: WorkspaceAccessService,
    private readonly hooks: WorkspaceHooksService,
    private readonly host: WorkspaceHostService,
    private readonly isolation: IsolationSummariesService,
  ) {}

  /** Without asking the agent manager. */
  async describe(client: ClientEntity, caller: UserInfoFromRequest): Promise<ClientResponseDto> {
    const { isAutoProvisioned = false } = await this.hooks.describeWorkspace(client.id);

    return {
      id: client.id,
      name: client.name,
      description: client.description,
      endpoint: client.endpoint,
      authenticationType: client.authenticationType,
      ...(client.authenticationType === AuthenticationType.MTLS
        ? { mtlsCertificate: describeMtlsClientCertificate(client.mtlsCertificate) }
        : {}),
      isAutoProvisioned,
      canManageWorkspaceConfiguration: await this.access.mayConfigure(client.id, caller),
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
      version: WORKSPACE_ENTRY_VERSION.of(client),
    };
  }

  /** With the configuration and the isolation of the computer, if its agent manager answers. */
  async describeWithHost(clients: readonly ClientEntity[], caller: UserInfoFromRequest): Promise<ClientResponseDto[]> {
    const answers = await Promise.all(
      clients.map(async (client) => {
        const answer = await this.describe(client, caller);

        answer.config = await this.host.getConfiguration(client.id);

        const isolation = await this.isolation.summarize(client.id, answer.config).catch(() => undefined);

        return isolation ? { ...answer, isolation } : answer;
      }),
    );

    return this.access.seesEverything(caller) ? await this.addSharedManagerCounts(answers) : answers;
  }

  /** Environments of one agent manager can read each other's files, also those of other workspaces. */
  private async addSharedManagerCounts(answers: ClientResponseDto[]): Promise<ClientResponseDto[]> {
    if (answers.length === 0) return answers;

    const counts = new Map<string, number>();

    for (const { endpoint } of await this.clients.listEndpoints()) {
      const key = normalizeClientEndpoint(endpoint);

      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    return answers.map((answer) => ({
      ...answer,
      sharedManagerWorkspaceCount: Math.max(0, (counts.get(normalizeClientEndpoint(answer.endpoint)) ?? 1) - 1),
    }));
  }
}
