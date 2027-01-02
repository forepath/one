import {
  AGENT_CONFIGURATION_CHANGES,
  AGENT_RECORDS,
  type AgentConfigurationChange,
  type AgentConfigurationChangesApi,
  type AgentPlatformPolicy,
  type AgentRecordsApi,
  PLATFORM_TOOL_SERVER,
  type PlatformToolServerApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  applyMcpRemovalTombstones,
  assertNoCredentialKeysInConfig,
  extractMcpEnvSecrets,
  extractProviderEnvSecrets,
  injectMcpSecretsIntoWire,
  injectPlatformContextMcpWire,
  type JsonObject,
  prepareConfigForSync,
  resolveProviderAuthSecrets,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { OpenCodeConfigClient } from '../clients/opencode-config.client';
import { OpenCodeServerClient } from '../clients/opencode-server.client';
import { OPENCODE_GLOBAL_CONFIG_PATH } from '../constants/opencode.constants';
import type { OpencodeSyncEffectiveResult } from '../types/opencode-config.types';
import type { OpencodeClient } from '../types/opencode-sdk.types';
import { implicitContextNamesOf } from '../utils/implicit-context.utils';
import { stripAllMcpRegistryClaims } from '../utils/mcp-registry.utils';
import { formatOpenCodeError } from '../utils/opencode-errors.utils';
import { parseSecrets } from '../utils/opencode-secrets.utils';

import { OpenCodeCatalogService } from './opencode-catalog.service';
import { OpenCodeOperationsService } from './opencode-operations.service';
import { OpenCodeSkillsService } from './opencode-skills.service';

/**
 * Pushes effective config + secrets to the worker.
 * Provider credentials use auth.set plus Docker Env for provider `env` names
 * (e.g. AZURE_RESOURCE_NAME); MCP secretEnv names use Docker Env; network proxy/CA
 * keys use Docker Env (the agent manager applies all of them). MCP secret values are also merged into
 * wire `mcp` environment/headers before PATCH.
 */
@Injectable()
export class OpenCodeConfigSyncService {
  private readonly logger = new Logger(OpenCodeConfigSyncService.name);

  constructor(
    @Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi,
    @Inject(AGENT_CONFIGURATION_CHANGES) private readonly changes: AgentConfigurationChangesApi,
    @Inject(PLATFORM_TOOL_SERVER) private readonly platformTools: PlatformToolServerApi,
    private readonly server: OpenCodeServerClient,
    private readonly config: OpenCodeConfigClient,
    private readonly operations: OpenCodeOperationsService,
    private readonly skills: OpenCodeSkillsService,
    private readonly catalog: OpenCodeCatalogService,
  ) {}

  /**
   * Push effective config + secrets into the OpenCode worker.
   * Returns structured success/failure (never silent `{ ok: true }` on skip/error).
   */
  async syncEffective(
    agentId: string,
    effective: Record<string, unknown>,
    parentSecrets: Record<string, string> = {},
    platformPolicy?: AgentPlatformPolicy,
  ): Promise<OpencodeSyncEffectiveResult> {
    const change = this.changes.begin(agentId);

    try {
      const result = await this.operations.runSync(agentId, () =>
        this.syncEffectiveInternal(agentId, effective, parentSecrets, change, platformPolicy),
      );

      if (result.ok) {
        change.complete(implicitContextNamesOf(effective));
      } else {
        change.fail(result.error ?? 'OpenCode config sync failed');
      }

      return result;
    } catch (error) {
      change.fail(error);

      throw error;
    }
  }

  private async syncEffectiveInternal(
    agentId: string,
    effective: Record<string, unknown>,
    parentSecrets: Record<string, string>,
    change: AgentConfigurationChange,
    platformPolicy?: AgentPlatformPolicy,
  ): Promise<OpencodeSyncEffectiveResult> {
    assertNoCredentialKeysInConfig(effective);

    const agent = await this.agents.findById(agentId);

    if (!agent) {
      return { ok: false, error: `Agent with ID '${agentId}' not found` };
    }

    if (!agent.containerId) {
      return { ok: false, defer: true, error: 'no running container' };
    }

    const agentSecrets = parseSecrets(agent.assistantUserSecrets);
    // Agent-layer secrets win over workspace/global for the same key.
    const secrets = { ...parentSecrets, ...agentSecrets };
    // Prepare once and reuse for container Env, auth.set, and OpenCode PATCH so allow/deny
    // filtering applies before any container-side side effects.
    // Strip registry first: manager has no catalog, so catalog identity is fail-closed here.
    // Controller mergeEffectiveForSync already verified transports before sending wire payloads.
    const prepared = prepareConfigForSync(stripAllMcpRegistryClaims(effective as JsonObject));

    try {
      const providerEnv = extractProviderEnvSecrets(secrets, prepared as Record<string, unknown>);
      const mcpEnv = extractMcpEnvSecrets(secrets, prepared as Record<string, unknown>);
      const environment = await change.applyEnvironment({
        secrets,
        variables: {
          managedKeys: [...providerEnv.managedKeys, ...mcpEnv.managedKeys],
          values: { ...providerEnv.values, ...mcpEnv.values },
        },
        platformPolicy,
      });

      if (!environment.ok) {
        return environment;
      }

      const containerId = environment.containerId ?? agent.containerId;

      await this.skills.installAutomationSkill(containerId);
      await this.skills.installPlanSkill(containerId);

      const client = await this.server.getClient(agentId, containerId);
      const authProblem = await this.applyProviderSecrets(
        agentId,
        client,
        resolveProviderAuthSecrets(secrets, prepared),
      );

      if (authProblem) {
        return { ok: false, error: authProblem };
      }

      // Durable agent settings live in OpenCode global config (`~/.config/opencode`).
      // SDK `config.update` targets `/config` (project), which does not persist for workers.
      // Inject MCP secrets after assert so stored overlays never hold credential-like keys.
      // PATCH merges mcp keys and rejects null deletes — tombstone removed servers with { enabled: false }.
      const securedWire = injectMcpSecretsIntoWire(structuredClone(prepared) as JsonObject, secrets) as JsonObject;
      // Platform context MCP server (worker image ≥ context-mcp label). Injected after allow/deny + secrets so
      // overlays can neither remove nor spoof it; when unavailable the tombstone pass disables a stale entry.
      const contextMcpOptions = await this.platformTools.buildWireOptions(agentId, containerId).catch(() => null);
      const wireConfig = contextMcpOptions ? injectPlatformContextMcpWire(securedWire, contextMcpOptions) : securedWire;
      const currentGlobal = await this.config.fetchJson<Record<string, unknown>>(
        agentId,
        containerId,
        OPENCODE_GLOBAL_CONFIG_PATH,
        {
          method: 'GET',
        },
      );
      const currentMcp =
        currentGlobal?.['mcp'] && typeof currentGlobal['mcp'] === 'object' && !Array.isArray(currentGlobal['mcp'])
          ? (currentGlobal['mcp'] as JsonObject)
          : null;
      const reconciledWire = applyMcpRemovalTombstones(wireConfig, currentMcp);
      const patched = await this.config.patchGlobalConfig(agentId, containerId, reconciledWire, currentGlobal);

      if (!patched.ok) {
        let message = patched.bodyText || patched.statusText || `HTTP ${patched.status}`;

        try {
          const parsed = JSON.parse(patched.bodyText) as unknown;

          message = formatOpenCodeError(parsed);
        } catch {
          // keep text body
        }

        this.logger.warn(`OpenCode config sync failed for ${agentId}: ${message}`);

        return { ok: false, error: message };
      }

      this.platformTools.invalidate(agentId);

      if (environment.egressProblem) {
        // Everything else was applied; surface the egress failure so the controller retries / notifies.
        return { ok: false, error: environment.egressProblem };
      }

      const unavailableModels = await this.catalog.listUnofferedWhitelistedModels(agentId, containerId, reconciledWire);

      return unavailableModels.length > 0 ? { ok: true, unavailableModels } : { ok: true };
    } catch (error) {
      const message = formatOpenCodeError(error);

      this.logger.warn(`OpenCode config sync failed for ${agentId}: ${message}`);

      return { ok: false, error: message };
    }
  }

  /** Hands the keys of the providers to OpenCode. Returns the problem when it refuses one. */
  private async applyProviderSecrets(
    agentId: string,
    client: OpencodeClient,
    authSecrets: ReturnType<typeof resolveProviderAuthSecrets>,
  ): Promise<string | null> {
    for (const [providerId, auth] of Object.entries(authSecrets)) {
      if (!client.auth?.set || !auth.key) {
        continue;
      }

      const body: { type: 'api'; key: string; metadata?: Record<string, string> } = {
        type: 'api',
        key: auth.key,
      };

      if (auth.metadata && Object.keys(auth.metadata).length > 0) {
        body.metadata = auth.metadata;
      }

      const authResult = await client.auth.set({
        path: { id: providerId },
        body,
      });

      if (authResult.error) {
        const message = formatOpenCodeError(authResult.error);

        this.logger.warn(`OpenCode auth.set failed for ${agentId}/${providerId}: ${message}`);

        return `auth.set failed for ${providerId}: ${message}`;
      }
    }

    return null;
  }
}
