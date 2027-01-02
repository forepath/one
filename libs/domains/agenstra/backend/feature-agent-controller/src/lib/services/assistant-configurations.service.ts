import type { AssistantConfigurationProvider } from '@forepath/agenstra/backend/util-contributor-host';
import {
  type EffectivePlatformSecurityPolicy,
  resolvePlatformSecurityPolicy,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable } from '@nestjs/common';

import { ClientAgentProxyService } from './client-agent-proxy.service';

/** Configurations of the installed assistants. Each environment belongs to one of them. */
@Injectable()
export class AssistantConfigurationsService {
  private readonly providers = new Map<string, AssistantConfigurationProvider>();

  constructor(private readonly environments: ClientAgentProxyService) {}

  register(provider: AssistantConfigurationProvider): void {
    this.providers.set(provider.getType(), provider);
  }

  /** Tables that tell what did not reach an environment. */
  listSyncTables(): string[] {
    return [...this.providers.values()].flatMap(({ syncTables }) => syncTables);
  }

  async buildPlatformPolicy(clientId: string, agentId: string): Promise<EffectivePlatformSecurityPolicy> {
    const provider = await this.findForEnvironment(clientId, agentId);

    return provider ? await provider.buildPlatformPolicy(clientId, agentId) : resolvePlatformSecurityPolicy([]);
  }

  /** Without `type`, the environment gets the assistant that was installed first. */
  async buildCreationPlatformPolicy(clientId: string, type?: string): Promise<EffectivePlatformSecurityPolicy> {
    const provider = (type ? this.providers.get(type) : undefined) ?? this.findFirst();

    return provider ? await provider.buildCreationPlatformPolicy(clientId) : resolvePlatformSecurityPolicy([]);
  }

  /** Brings everything to an environment again. Nobody waits for it. */
  synchronize(clientId: string, agentId: string): void {
    if (this.providers.size <= 1) {
      this.findFirst()?.synchronize(clientId, agentId);

      return;
    }

    void this.findForEnvironment(clientId, agentId)
      .then((provider) => provider?.synchronize(clientId, agentId))
      .catch(() => undefined);
  }

  async markPending(clientId: string, agentId: string): Promise<void> {
    await (await this.findForEnvironment(clientId, agentId))?.markPending(clientId, agentId);
  }

  /** The environment is gone, so its assistant is no longer known. */
  async forget(clientId: string, agentId: string): Promise<void> {
    for (const provider of this.providers.values()) await provider.forget(clientId, agentId);
  }

  private findFirst(): AssistantConfigurationProvider | null {
    return [...this.providers.values()][0] ?? null;
  }

  private async findForEnvironment(clientId: string, agentId: string): Promise<AssistantConfigurationProvider | null> {
    if (this.providers.size <= 1) return this.findFirst();

    const { agentType } = await this.environments.getClientAgent(clientId, agentId);

    return this.providers.get(agentType) ?? null;
  }
}
