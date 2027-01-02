import type { AssistantConfigurationProvider } from '@forepath/agenstra/backend/util-contributor-host';
import type { EffectivePlatformSecurityPolicy } from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable } from '@nestjs/common';

import { OPENCODE_KEY } from '../constants/opencode.constants';
import { OpencodeConfigSyncTargetsService } from '../services/opencode-config-sync-targets.service';
import { OpencodeEffectiveConfigSyncService } from '../services/opencode-effective-config-sync.service';
import { OpencodeLayerFilesSyncService } from '../services/opencode-layer-files-sync.service';

/** Configuration of OpenCode for all workspaces, for one, and for single environments. */
@Injectable()
export class OpencodeAssistant implements AssistantConfigurationProvider {
  readonly syncTables = ['opencode_config_sync_targets', 'opencode_layer_file_sync_targets'];

  constructor(
    private readonly effectiveConfig: OpencodeEffectiveConfigSyncService,
    private readonly configSyncTargets: OpencodeConfigSyncTargetsService,
    private readonly layerFiles: OpencodeLayerFilesSyncService,
  ) {}

  getType(): string {
    return OPENCODE_KEY;
  }

  async buildPlatformPolicy(clientId: string, agentId: string): Promise<EffectivePlatformSecurityPolicy> {
    return await this.effectiveConfig.buildPlatformPolicy(clientId, agentId);
  }

  async buildCreationPlatformPolicy(clientId: string): Promise<EffectivePlatformSecurityPolicy> {
    return await this.effectiveConfig.buildCreationPlatformPolicy(clientId);
  }

  synchronize(clientId: string, agentId: string): void {
    void this.layerFiles.resetFailedAndEmitAllForAgent(clientId, agentId).catch(() => undefined);
    void this.configSyncTargets.markAndProcessAgent(clientId, agentId).catch(() => undefined);
  }

  async markPending(clientId: string, agentId: string): Promise<unknown> {
    return await this.configSyncTargets.markAgentPending(clientId, agentId);
  }

  async forget(clientId: string, agentId: string): Promise<void> {
    await this.configSyncTargets.removeAgentTarget(clientId, agentId);
  }
}
