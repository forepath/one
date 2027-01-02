import {
  CONFIGURATION_NOTICES,
  type ConfigurationLayer,
  type ConfigurationNoticesApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  assertNoV1RootKeys,
  assertOverlayRespectsHeredity,
  assertSecretsRespectLocks,
  type HeredityParentLayer,
} from '@forepath/agenstra/shared/util-opencode-config';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';

import type {
  OpencodeConfigResponseDto,
  OpencodeConfigSyncSummaryDto,
  UpsertOpencodeConfigDto,
} from '../dto/opencode-config.dto';
import type { AgentConfigLayerSnapshot } from '../types/opencode-config-change.types';
import { hasAgentConfigChanges, summarizeAgentConfigChange } from '../utils/opencode-config-change.utils';
import { composeStoredLayer } from '../utils/opencode-config-storage.utils';
import { assertNoCredentialKeysInConfig, rejectInvalidConfig } from '../utils/opencode-config-validation.utils';

import { OpencodeConfigSyncTargetsService } from './opencode-config-sync-targets.service';
import { OpencodeConfigService } from './opencode-config.service';
import { OpencodeManagerClientService } from './opencode-manager-client.service';

interface ParentLayers {
  global: HeredityParentLayer;
  workspace: HeredityParentLayer;
}

/** Saves the configuration of each layer, announces what has changed, and brings it to the environments. */
@Injectable()
export class OpencodeConfigEditorService {
  private readonly logger = new Logger(OpencodeConfigEditorService.name);

  constructor(
    private readonly layers: OpencodeConfigService,
    private readonly managerClient: OpencodeManagerClientService,
    private readonly configSyncTargets: OpencodeConfigSyncTargetsService,
    @Inject(CONFIGURATION_NOTICES) private readonly notices: ConfigurationNoticesApi,
  ) {}

  async getGlobal(): Promise<OpencodeConfigResponseDto> {
    return await this.layers.getGlobal();
  }

  async putGlobal(dto: UpsertOpencodeConfigDto, userId: string | undefined): Promise<OpencodeConfigResponseDto> {
    const before = await this.layers.getGlobal();
    const response = await this.layers.putGlobal(dto);

    this.announceChange({ layer: 'global', clientId: null, agentId: null }, before, response, dto.secrets, userId);
    this.runInBackground(this.configSyncTargets.markAndProcessAll(), 'after global PUT');

    return response;
  }

  async getWorkspace(clientId: string): Promise<OpencodeConfigResponseDto> {
    return await this.layers.getClient(clientId);
  }

  async putWorkspace(
    clientId: string,
    dto: UpsertOpencodeConfigDto,
    userId: string | undefined,
  ): Promise<OpencodeConfigResponseDto> {
    const before = await this.layers.getClient(clientId);
    const response = await this.layers.putClient(clientId, dto);

    this.announceChange({ layer: 'workspace', clientId, agentId: null }, before, response, dto.secrets, userId);
    this.runInBackground(this.configSyncTargets.markAndProcessClient(clientId), `for client ${clientId}`);

    return response;
  }

  async getEnvironment(clientId: string, agentId: string): Promise<OpencodeConfigResponseDto> {
    const stored = await this.managerClient.get(clientId, agentId);
    const parents = await this.layers.getLayerParents(clientId);

    return await this.toEnvironmentResponse(stored, parents, await this.configSyncTargets.getSummaryForAgent(agentId));
  }

  async putEnvironment(
    clientId: string,
    agentId: string,
    dto: UpsertOpencodeConfigDto,
    userId: string | undefined,
  ): Promise<OpencodeConfigResponseDto> {
    if (dto.locks?.length) {
      throw new BadRequestException('Explicit locks are not supported on the Environment layer');
    }

    assertNoCredentialKeysInConfig(dto.config);
    assertNoCredentialKeysInConfig(dto.overrides);

    const parents = await this.layers.getLayerParents(clientId);
    const { lockedPaths, inheritedAdditive } = this.layers.computeHeredity(parents.global, parents.workspace);
    const before = await this.managerClient.get(clientId, agentId);
    const sanitized = await this.layers.sanitizeUpsertAgainstAllowDeny(dto, {
      parentOverlaysLowToHigh: [parents.workspace.overlay ?? {}, parents.global.overlay ?? {}],
      inheritedAdditive,
      existingConfig: before.config,
      existingOverrides: before.overrides,
    });
    const config = sanitized.config ?? undefined;
    const overrides = sanitized.overrides ?? undefined;

    rejectInvalidConfig(() => {
      assertNoV1RootKeys(config);
      assertNoV1RootKeys(overrides);
      assertOverlayRespectsHeredity(config, lockedPaths, inheritedAdditive);
      assertOverlayRespectsHeredity(overrides, lockedPaths, inheritedAdditive);
      assertSecretsRespectLocks(sanitized.secrets ?? undefined, lockedPaths);
    });

    const saved = await this.managerClient.put(clientId, agentId, { ...sanitized, locks: undefined });
    const sync = await this.configSyncTargets.markAndProcessAgent(clientId, agentId);

    this.announceChange({ layer: 'environment', clientId, agentId }, before, saved, sanitized.secrets, userId);

    return await this.toEnvironmentResponse(saved, parents, sync);
  }

  private async toEnvironmentResponse(
    stored: OpencodeConfigResponseDto,
    { global, workspace }: ParentLayers,
    sync: OpencodeConfigSyncSummaryDto | null,
  ): Promise<OpencodeConfigResponseDto> {
    const heredity = this.layers.computeHeredity(global, workspace);
    const environment = composeStoredLayer(stored.config, stored.overrides);
    const effective = this.layers.mergeEffective(environment, workspace.overlay, global.overlay);

    return {
      ...stored,
      config: stored.config ?? {},
      overrides: stored.overrides ?? {},
      locks: [],
      effective,
      lockedPaths: heredity.lockedPaths,
      inheritedAdditive: heredity.inheritedAdditive,
      sync,
      unavailableModels: await this.layers.listUnavailableModels(effective),
      platformPolicy: this.layers.resolvePlatformPolicy({
        global: global.overlay,
        workspace: workspace.overlay,
        environment,
      }),
    };
  }

  private announceChange(
    place: { layer: ConfigurationLayer; clientId: string | null; agentId: string | null },
    before: AgentConfigLayerSnapshot,
    after: AgentConfigLayerSnapshot,
    secretsPatch: Record<string, string> | null | undefined,
    userId: string | undefined,
  ): void {
    const summary = summarizeAgentConfigChange(before, after, secretsPatch);

    if (hasAgentConfigChanges(summary)) {
      this.notices.publishAgentConfigUpdated({ ...place, ...summary, updatedByUserId: userId ?? null });
    }
  }

  /** The user does not wait for the environments. What fails here is repeated by the job. */
  private runInBackground(sync: Promise<void>, purpose: string): void {
    void sync.catch((error: unknown) => {
      const err = error as { message?: string };

      this.logger.warn(`Cascade OpenCode config sync failed ${purpose}: ${err.message ?? 'unknown'}`);
    });
  }
}
