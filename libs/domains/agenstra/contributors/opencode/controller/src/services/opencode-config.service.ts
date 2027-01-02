import {
  buildAllowDenyContext,
  computeHeredityMetadata,
  enforceAllowDenyOnOverlay,
  mergeConfigs,
  mergeSecrets as mergeSecretMaps,
  prepareConfigForSync,
  resolvePlatformSecurityPolicy,
  type EffectivePlatformSecurityPolicy,
  type HeredityParentLayer,
  type InheritedAdditiveEntry,
  type JsonObject,
} from '@forepath/agenstra/shared/util-opencode-config';
import {
  collectMcpRegistryClaims,
  stripUnverifiedMcpRegistryClaims,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import {
  parseProviderModelRef,
  unavailableModelRefs,
  type OpencodeUnavailableModelRef,
} from '@forepath/agenstra/shared/util-opencode-providers';
import { Injectable } from '@nestjs/common';

import { OpencodeConfigResponseDto, UpsertOpencodeConfigDto } from '../dto/opencode-config.dto';
import type { ClientOpencodeConfigEntity } from '../entities/client-opencode-config.entity';
import type { GlobalOpencodeConfigEntity } from '../entities/global-opencode-config.entity';
import { ClientOpencodeConfigRepository } from '../repositories/client-opencode-config.repository';
import { GlobalOpencodeConfigRepository } from '../repositories/global-opencode-config.repository';
import type { AllowDenySanitizeOptions } from '../types/opencode-config.types';
import {
  applyConfigUpsert,
  composeStoredLayer,
  parseStoredSecrets,
  readStoredOverlay,
  toConfigResponse,
  toHeredityParent,
} from '../utils/opencode-config-storage.utils';
import { assertWritableOverlay, assertWritableSecrets } from '../utils/opencode-config-validation.utils';

import { OpencodeMcpServersCatalogService } from './opencode-mcp-servers-catalog.service';
import { OpencodeProvidersCatalogService } from './opencode-providers-catalog.service';

/**
 * Three-layer OpenCode config merge (later layers win for replace semantics):
 * environment (agent) < workspace (client) < admin (global).
 * Each layer is composed as merge(config, overrides) before cross-layer merge.
 */
@Injectable()
export class OpencodeConfigService {
  constructor(
    private readonly globalConfigs: GlobalOpencodeConfigRepository,
    private readonly clientConfigs: ClientOpencodeConfigRepository,
    private readonly mcpCatalog: OpencodeMcpServersCatalogService,
    private readonly providersCatalog: OpencodeProvidersCatalogService,
  ) {}

  /**
   * `model_allow` entries of an effective config that OpenCode will not offer (deprecated / alpha in the models.dev
   * catalog). OpenCode drops those models even when they are whitelisted, so the editor warns about them.
   */
  async listUnavailableModels(
    effective: Record<string, unknown> | null | undefined,
  ): Promise<OpencodeUnavailableModelRef[]> {
    const raw = effective?.['model_allow'];
    const refs = Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];

    if (refs.length === 0) {
      return [];
    }

    const providerIds = refs.map((ref) => parseProviderModelRef(ref)?.providerId).filter((id): id is string => !!id);
    const catalog = await this.providersCatalog.listProvidersByIds(providerIds);

    return unavailableModelRefs(catalog, refs);
  }

  async getGlobal(): Promise<OpencodeConfigResponseDto> {
    return await this.toGlobalResponse(await this.globalConfigs.findCurrent());
  }

  async putGlobal(dto: UpsertOpencodeConfigDto): Promise<OpencodeConfigResponseDto> {
    const stored = await this.globalConfigs.findCurrent();
    const sanitized = await this.sanitizeUpsertAgainstAllowDeny(dto, {
      parentOverlaysLowToHigh: [],
      inheritedAdditive: [],
      existingConfig: stored?.config,
      existingOverrides: stored?.overrides,
    });

    assertWritableOverlay(sanitized.config, [], []);
    assertWritableOverlay(sanitized.overrides, [], []);

    const row = stored ?? this.globalConfigs.create();

    applyConfigUpsert(row, sanitized);

    return await this.toGlobalResponse(await this.globalConfigs.save(row));
  }

  async getClient(clientId: string): Promise<OpencodeConfigResponseDto> {
    const row = await this.clientConfigs.findByClientId(clientId);

    return await this.toClientResponse(row, toHeredityParent(await this.globalConfigs.findCurrent()));
  }

  async putClient(clientId: string, dto: UpsertOpencodeConfigDto): Promise<OpencodeConfigResponseDto> {
    const globalLayer = toHeredityParent(await this.globalConfigs.findCurrent());
    const { lockedPaths, inheritedAdditive } = computeHeredityMetadata(globalLayer);
    const stored = await this.clientConfigs.findByClientId(clientId);
    const sanitized = await this.sanitizeUpsertAgainstAllowDeny(dto, {
      parentOverlaysLowToHigh: [globalLayer.overlay ?? {}],
      inheritedAdditive,
      existingConfig: stored?.config,
      existingOverrides: stored?.overrides,
    });

    assertWritableOverlay(sanitized.config, lockedPaths, inheritedAdditive);
    assertWritableOverlay(sanitized.overrides, lockedPaths, inheritedAdditive);
    assertWritableSecrets(sanitized.secrets, lockedPaths);

    const row = stored ?? this.clientConfigs.create(clientId);

    applyConfigUpsert(row, sanitized);

    return await this.toClientResponse(await this.clientConfigs.save(row), globalLayer);
  }

  /**
   * Merge layers low → high: agent → workspace → global.
   * Each argument should already be a composed layer overlay (config + overrides).
   * Returns the editor-facing merge (keeps platform keys such as `model_allow`).
   * Worker sync must run {@link prepareConfigForSync} on the result.
   */
  mergeEffective(
    agentConfig: Record<string, unknown> | null | undefined,
    workspaceConfig: Record<string, unknown> | null | undefined,
    globalConfig: Record<string, unknown> | null | undefined,
  ): Record<string, unknown> {
    return mergeConfigs(
      (agentConfig as JsonObject) ?? {},
      (workspaceConfig as JsonObject) ?? {},
      (globalConfig as JsonObject) ?? {},
    );
  }

  /**
   * Worker-ready effective config:
   * merge layers → strip unverified MCP registry claims (catalog transport proof) →
   * prepareConfigForSync (model/MCP allow-deny materialization + OpenCode wire).
   */
  async mergeEffectiveForSync(
    agentConfig: Record<string, unknown> | null | undefined,
    workspaceConfig: Record<string, unknown> | null | undefined,
    globalConfig: Record<string, unknown> | null | undefined,
  ): Promise<Record<string, unknown>> {
    const merged = this.mergeEffective(agentConfig, workspaceConfig, globalConfig) as JsonObject;
    const catalogByName = await this.loadMcpCatalogByNames(collectMcpRegistryClaims(merged));
    const stripped = stripUnverifiedMcpRegistryClaims(merged, catalogByName) as JsonObject;

    return prepareConfigForSync(stripped);
  }

  mergeSecrets(
    agentSecrets: Record<string, string>,
    workspaceSecrets: Record<string, string>,
    globalSecrets: Record<string, string>,
  ): Record<string, string> {
    return mergeSecretMaps(agentSecrets, workspaceSecrets, globalSecrets);
  }

  /**
   * Effective platform security policy (egress + message filters) with provenance for the given layers
   * (composed overlays). Omitted layers do not contribute.
   */
  resolvePlatformPolicy(layers: {
    global?: Record<string, unknown> | null;
    workspace?: Record<string, unknown> | null;
    environment?: Record<string, unknown> | null;
  }): EffectivePlatformSecurityPolicy {
    return resolvePlatformSecurityPolicy([
      { source: 'global', overlay: layers.global ?? null },
      { source: 'workspace', overlay: layers.workspace ?? null },
      { source: 'environment', overlay: layers.environment ?? null },
    ]);
  }

  computeHeredity(...parents: Array<HeredityParentLayer | null | undefined>): {
    lockedPaths: string[];
    inheritedAdditive: InheritedAdditiveEntry[];
  } {
    return computeHeredityMetadata(...parents);
  }

  async getLayerConfigs(clientId?: string): Promise<{
    global: Record<string, unknown>;
    workspace: Record<string, unknown>;
  }> {
    const layers = await this.getLayerParents(clientId);

    return {
      global: layers.global.overlay ?? {},
      workspace: layers.workspace.overlay ?? {},
    };
  }

  async getLayerParents(clientId?: string): Promise<{
    global: HeredityParentLayer;
    workspace: HeredityParentLayer;
  }> {
    const globalRow = await this.globalConfigs.findCurrent();
    const workspaceRow = clientId ? await this.clientConfigs.findByClientId(clientId) : null;

    return {
      global: toHeredityParent(globalRow),
      workspace: toHeredityParent(workspaceRow),
    };
  }

  async getLayerSecrets(clientId?: string): Promise<{
    global: Record<string, string>;
    workspace: Record<string, string>;
  }> {
    const globalRow = await this.globalConfigs.findCurrent();
    const workspaceRow = clientId ? await this.clientConfigs.findByClientId(clientId) : null;

    return {
      global: parseStoredSecrets(globalRow?.secrets),
      workspace: parseStoredSecrets(workspaceRow?.secrets),
    };
  }

  /**
   * Force allow/deny constraints onto an upsert DTO before persist.
   * Strips unverified MCP `registry` claims (catalog transport must match), then
   * deletes prohibited local map entries and writes `{ disabled: true }` stubs for prohibited inherited keys.
   * Clears prohibited default models and model allow/deny refs whose provider is outside provider lists.
   */
  async sanitizeUpsertAgainstAllowDeny(
    dto: UpsertOpencodeConfigDto,
    options: AllowDenySanitizeOptions,
  ): Promise<UpsertOpencodeConfigDto> {
    // Always sanitize the composed layer (incoming patch or stored rows) so partial PUTs
    // and legacy/poisoned MCP registry claims are healed on every write.
    const claimedNames = [
      ...collectMcpRegistryClaims(dto.config as JsonObject | undefined),
      ...collectMcpRegistryClaims(dto.overrides as JsonObject | undefined),
      ...collectMcpRegistryClaims(options.existingConfig as JsonObject | undefined),
      ...collectMcpRegistryClaims(options.existingOverrides as JsonObject | undefined),
    ];
    const catalogByName = await this.loadMcpCatalogByNames(claimedNames);
    const verifiedConfig = stripUnverifiedMcpRegistryClaims(
      (dto.config !== undefined ? dto.config : options.existingConfig) as JsonObject,
      catalogByName,
    ) as JsonObject;
    const verifiedOverrides = stripUnverifiedMcpRegistryClaims(
      (dto.overrides !== undefined ? dto.overrides : options.existingOverrides) as JsonObject,
      catalogByName,
    ) as JsonObject;
    const nextConfig = readStoredOverlay(verifiedConfig);
    const nextOverrides = readStoredOverlay(verifiedOverrides);
    const composed = composeStoredLayer(nextConfig, nextOverrides);
    const effective = mergeConfigs(composed, ...options.parentOverlaysLowToHigh);
    const context = buildAllowDenyContext(effective, options.inheritedAdditive);

    return {
      ...dto,
      config: enforceAllowDenyOnOverlay(verifiedConfig, context, {
        seedMissingInheritedDisables: true,
      }),
      overrides: enforceAllowDenyOnOverlay(verifiedOverrides, context, {
        seedMissingInheritedDisables: false,
      }),
    };
  }

  private async loadMcpCatalogByNames(names: readonly string[]): Promise<Record<string, OpencodeBuiltinMcpServer>> {
    const rows = await this.mcpCatalog.listServersByNames(names);
    const byName: Record<string, OpencodeBuiltinMcpServer> = {};

    for (const row of rows) {
      byName[row.name] = {
        name: row.name,
        title: row.title,
        description: row.description,
        version: row.version,
        status: row.status,
        websiteUrl: row.websiteUrl,
        packages: Array.isArray(row.packages) ? (row.packages as OpencodeBuiltinMcpServer['packages']) : [],
        remotes: Array.isArray(row.remotes) ? (row.remotes as OpencodeBuiltinMcpServer['remotes']) : [],
      };
    }

    return byName;
  }

  private async toGlobalResponse(row: GlobalOpencodeConfigEntity | null): Promise<OpencodeConfigResponseDto> {
    const response = toConfigResponse(row);

    // The editor shows `effective` while a lock is not saved yet, also in the highest layer.
    response.effective = composeStoredLayer(row?.config, row?.overrides);
    response.platformPolicy = this.resolvePlatformPolicy({ global: response.effective });
    response.unavailableModels = await this.listUnavailableModels(response.effective);

    return response;
  }

  private async toClientResponse(
    row: ClientOpencodeConfigEntity | null,
    globalLayer: HeredityParentLayer,
  ): Promise<OpencodeConfigResponseDto> {
    const overlay = composeStoredLayer(row?.config, row?.overrides);
    const heredity = computeHeredityMetadata(globalLayer);
    const response = toConfigResponse(row);

    response.effective = this.mergeEffective(null, overlay, globalLayer.overlay);
    response.lockedPaths = heredity.lockedPaths;
    response.inheritedAdditive = heredity.inheritedAdditive;
    response.platformPolicy = this.resolvePlatformPolicy({ global: globalLayer.overlay, workspace: overlay });
    response.unavailableModels = await this.listUnavailableModels(response.effective);

    return response;
  }
}
