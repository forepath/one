import {
  resolvePlatformSecurityPolicy,
  type EffectivePlatformSecurityPolicy,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable } from '@nestjs/common';

import type { OpencodeAgentSyncResult, OpencodeEffectivePayload } from '../types/opencode-sync.types';
import { composeStoredLayer } from '../utils/opencode-config-storage.utils';

import { OpencodeConfigService } from './opencode-config.service';
import { OpencodeManagerClientService } from './opencode-manager-client.service';

/**
 * Builds and pushes fully merged OpenCode config (global → workspace → agent) + secrets to workers.
 */
@Injectable()
export class OpencodeEffectiveConfigSyncService {
  constructor(
    private readonly opencodeConfigService: OpencodeConfigService,
    private readonly managerClient: OpencodeManagerClientService,
  ) {}

  async buildEffectivePayload(clientId: string, agentId: string): Promise<OpencodeEffectivePayload> {
    const layers = await this.opencodeConfigService.getLayerConfigs(clientId);
    const secrets = await this.opencodeConfigService.getLayerSecrets(clientId);
    const agentConfig = await this.managerClient.get(clientId, agentId);
    const agentOverlay = composeStoredLayer(agentConfig.config, agentConfig.overrides);
    const effective = await this.opencodeConfigService.mergeEffectiveForSync(
      agentOverlay,
      layers.workspace,
      layers.global,
    );
    // Agent-layer secrets are merged inside manager syncEffective; pass workspace + global only.
    const workerSecrets = this.opencodeConfigService.mergeSecrets({}, secrets.workspace, secrets.global);
    // Platform security roots never reach the OpenCode wire: resolve them separately (with provenance).
    const platformPolicy = resolvePlatformSecurityPolicy([
      { source: 'global', overlay: layers.global },
      { source: 'workspace', overlay: layers.workspace },
      { source: 'environment', overlay: agentOverlay },
    ]);

    return { effective, secrets: workerSecrets, platformPolicy };
  }

  /**
   * Effective platform security policy (egress, message filters) of an existing agent: global, workspace and the
   * agent's environment layer. Same resolution as {@link buildEffectivePayload} without the OpenCode config or secrets.
   */
  async buildPlatformPolicy(clientId: string, agentId: string): Promise<EffectivePlatformSecurityPolicy> {
    const layers = await this.opencodeConfigService.getLayerConfigs(clientId);
    const agentConfig = await this.managerClient.get(clientId, agentId);
    const agentOverlay = composeStoredLayer(agentConfig.config, agentConfig.overrides);

    return resolvePlatformSecurityPolicy([
      { source: 'global', overlay: layers.global },
      { source: 'workspace', overlay: layers.workspace },
      { source: 'environment', overlay: agentOverlay },
    ]);
  }

  /** Effective platform security policy for a new agent (workspace + global; no environment layer yet). */
  async buildCreationPlatformPolicy(clientId: string): Promise<EffectivePlatformSecurityPolicy> {
    const layers = await this.opencodeConfigService.getLayerConfigs(clientId);

    return resolvePlatformSecurityPolicy([
      { source: 'global', overlay: layers.global },
      { source: 'workspace', overlay: layers.workspace },
    ]);
  }

  /** Sync one agent with the full layered effective config. */
  async syncAgent(clientId: string, agentId: string): Promise<OpencodeAgentSyncResult> {
    const { effective, secrets, platformPolicy } = await this.buildEffectivePayload(clientId, agentId);
    const result = await this.managerClient.syncEffective(clientId, agentId, effective, secrets, platformPolicy);

    return { ...result, platformPolicy };
  }
}
