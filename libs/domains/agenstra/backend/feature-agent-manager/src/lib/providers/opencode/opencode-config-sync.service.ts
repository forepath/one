import { isDeepStrictEqual } from 'node:util';

import {
  applySecretsPatch,
  assertNoCredentialKeysInConfig,
  assertValidPlatformSecurityConfig,
  normalizeEffectiveEgressPolicy,
  OpencodeConfigValidationError,
  buildAllowDenyContext,
  composeLayerOverlay,
  enforceAllowDenyOnOverlay,
  extractMcpEnvSecrets,
  extractNetworkSecrets,
  extractProviderEnvSecrets,
  applyMcpRemovalTombstones,
  injectMcpSecretsIntoWire,
  injectPlatformContextMcpWire,
  isPlatformContextMcpServerKey,
  isPemCertificateMaterial,
  migrateConfigV1ToV2,
  prepareConfigForSync,
  resolveProviderAuthSecrets,
  AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR,
  AGENSTRA_TICKET_AUTOMATION_SKILL_MD,
  AGENSTRA_CHAT_PLAN_SKILL_ABS_DIR,
  AGENSTRA_CHAT_PLAN_SKILL_MD,
  type JsonObject,
} from '@forepath/agenstra/shared/util-opencode-config';
import { mcpServerConfigKey } from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import { KeyedFifoQueue } from '@forepath/shared/backend/util-keyed-queue';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import {
  AgentOpencodeConfigResponseDto,
  OpencodeAgentInfoDto,
  OpencodeAgentsListResponseDto,
  OpencodeCommandInfoDto,
  OpencodeCommandsListResponseDto,
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListResponseDto,
  SyncAgentPlatformPolicyDto,
  UpsertAgentOpencodeConfigDto,
} from '../../dto/agent-opencode-config.dto';
import { AgentsRepository } from '../../repositories/agents.repository';
import { AgentContextMcpService } from '../../services/agent-context-mcp.service';
import {
  AgentEgressService,
  EGRESS_GUARDED_AGENT_CAP_DROP,
  type AgentEgressApplyResult,
} from '../../services/agent-egress.service';
import { AgentGraphReferencesService } from '../../services/agent-graph-references.service';
import { AgentMessageFiltersService } from '../../services/agent-message-filters.service';
import { AgentRuntimeRefreshService } from '../../services/agent-runtime-refresh.service';
import { DockerService } from '../../services/docker.service';
import {
  CONFIG_SYNC_ENVIRONMENT_PROGRESS_STEPS,
  CONFIG_SYNC_RESTART_ENVIRONMENT_PROGRESS_STEPS,
  EnvironmentProgressService,
  EnvironmentProgressTracker,
} from '../../services/environment-progress.service';
import { WaitingLinesService } from '../../services/waiting-lines.service';
import {
  parseAgentEnvironmentBaseline,
  serializeAgentEnvironmentBaseline,
  shieldAgentEnvironmentVariables,
  withAgentEnvironmentLock,
} from '../../utils/agent-environment-baseline.utils';
import { isolationRuntimeArgs, isolationRuntimeOptions } from '../../utils/container-isolation.utils';
import {
  OPENCODE_SYNC_QUEUE_WAIT_MS,
  OpencodeAgentBusyError,
  readOpencodeAgentOperationWaitMs,
  readOpencodeConfigReloadTimeoutMs,
} from '../../utils/opencode-agent-operations.utils';

import { OpenCodeClientFactory } from './opencode-client.factory';
import { watchOpencodeGlobalDisposed } from './opencode-global-reload';
import { unofferedWhitelistedModels, whitelistedModelRefs } from './opencode-offered-models';
import { OPENCODE_HTTP_REQUEST_TIMEOUT_MS } from './opencode-provider.config';
import type { OpenCodeAgentInfo } from './opencode-sdk.types';

const NETWORK_CA_CERT_RELATIVE_PATH = '.agenstra/extra-ca.pem';
/** POSIX env names only: config-declared names become Docker `NAME=value` entries and plain object keys. */
const CONTAINER_ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function isContainerEnvName(name: string): boolean {
  return CONTAINER_ENV_NAME_PATTERN.test(name) && name !== '__proto__';
}

interface GlobalConfigPatchResult {
  ok: boolean;
  status: number;
  statusText: string;
  /** Response body of a failed PATCH. */
  bodyText: string;
}

/** Carries the progress tracker of a container recreation triggered during config sync. */
interface ConfigSyncProgressRef {
  agentName?: string;
  tracker?: EnvironmentProgressTracker;
}

export interface OpencodeSyncEffectiveResult {
  ok: boolean;
  /** Keep controller sync target pending (container missing / not ready). */
  defer?: boolean;
  error?: string;
  /** Whitelisted `provider/model` refs OpenCode does not offer after the sync (absent when all are offered). */
  unavailableModels?: string[];
}

function isPlainJsonObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Manager has no MCP catalog DB: drop `registry` when the map key does not match
 * {@link mcpServerConfigKey}(registry). Controller sync re-verifies transport against the catalog.
 */
function stripMismatchedMcpRegistryClaims(overlay: JsonObject | null | undefined): JsonObject {
  const config = migrateConfigV1ToV2(overlay ?? {});
  const mcp = isPlainJsonObject(config['mcp']) ? { ...(config['mcp'] as JsonObject) } : null;

  if (!mcp || !isPlainJsonObject(mcp['servers'])) {
    return config;
  }

  const servers = { ...(mcp['servers'] as JsonObject) };
  let changed = false;

  for (const [key, value] of Object.entries(servers)) {
    if (!isPlainJsonObject(value)) {
      continue;
    }

    const entry = { ...value };
    const registry = typeof entry['registry'] === 'string' ? entry['registry'].trim() : '';

    if (!registry || mcpServerConfigKey(registry) === key.trim()) {
      continue;
    }

    delete entry['registry'];
    servers[key] = entry;
    changed = true;
  }

  if (!changed) {
    return config;
  }

  mcp['servers'] = servers;
  config['mcp'] = mcp;

  return config;
}

/**
 * Remove every MCP `registry` claim (nested or flat wire). Used before manager /sync prepare so
 * catalog identity cannot be asserted without controller catalog verification.
 */
function stripAllMcpRegistryClaims(overlay: JsonObject | null | undefined): JsonObject {
  const config = structuredClone(migrateConfigV1ToV2(overlay ?? {}));
  const mcp = config['mcp'];

  if (!isPlainJsonObject(mcp)) {
    return config;
  }

  if (isPlainJsonObject(mcp['servers'])) {
    const servers = { ...(mcp['servers'] as JsonObject) };

    for (const [key, value] of Object.entries(servers)) {
      if (!isPlainJsonObject(value) || value['registry'] === undefined) {
        continue;
      }

      const entry = { ...value };

      delete entry['registry'];
      servers[key] = entry;
    }

    mcp['servers'] = servers;
    config['mcp'] = mcp;

    return config;
  }

  // Flat OpenCode wire shape under mcp.
  const nextMcp: JsonObject = {};

  for (const [key, value] of Object.entries(mcp)) {
    if (!isPlainJsonObject(value)) {
      nextMcp[key] = value;
      continue;
    }

    const entry = { ...value };

    delete entry['registry'];
    nextMcp[key] = entry;
  }

  config['mcp'] = nextMcp;

  return config;
}

function parseSecrets(raw: string | null | undefined): Record<string, string> {
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const out: Record<string, string> = {};

    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string') {
        out[key] = value;
      }
    }

    return out;
  } catch {
    return {};
  }
}

function escapeForShell(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Extract a readable message from OpenCode SDK / HTTP error payloads. */
function formatOpenCodeError(error: unknown): string {
  if (error == null) {
    return 'unknown error';
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'object') {
    const record = error as Record<string, unknown>;

    if (typeof record['message'] === 'string' && record['message'].trim()) {
      return record['message'];
    }

    const data = record['data'];

    if (data && typeof data === 'object') {
      const nested = data as Record<string, unknown>;

      if (typeof nested['message'] === 'string' && nested['message'].trim()) {
        return nested['message'];
      }
    }

    try {
      return JSON.stringify(error);
    } catch {
      return 'unknown error';
    }
  }

  return String(error);
}

/**
 * Persists per-agent OpenCode config and pushes effective config + secrets to the worker.
 * Provider credentials use auth.set plus Docker Env for provider `env` names
 * (e.g. AZURE_RESOURCE_NAME); MCP secretEnv names use Docker Env; network proxy/CA
 * keys use Docker Env (recreate when changed). MCP secret values are also merged into
 * wire `mcp` environment/headers before PATCH.
 */
@Injectable()
export class OpenCodeConfigSyncService {
  private readonly logger = new Logger(OpenCodeConfigSyncService.name);
  private configSyncedBroadcaster?: (agentId: string) => void;
  /**
   * Config syncs and MCP authorization calls of one agent run one after another: both change the worker's OpenCode
   * config, and each change reloads OpenCode's instances. Overlapping, a call reaches an instance that is being
   * disposed (it then runs with the old config or hangs). In-process: one agent-manager owns an agent's worker.
   */
  private readonly agentOperations = new KeyedFifoQueue(() => new OpencodeAgentBusyError());

  constructor(
    private readonly agentsRepository: AgentsRepository,
    private readonly clientFactory: OpenCodeClientFactory,
    private readonly dockerService: DockerService,
    @Optional()
    private readonly environmentProgress?: EnvironmentProgressService,
    @Optional()
    private readonly agentRuntimeRefresh?: AgentRuntimeRefreshService,
    @Optional()
    private readonly agentEgress?: AgentEgressService,
    @Optional()
    private readonly messageFilters?: AgentMessageFiltersService,
    @Optional()
    private readonly contextMcp?: AgentContextMcpService,
    @Optional()
    private readonly graphReferences?: AgentGraphReferencesService,
    @Optional()
    waitingLines?: WaitingLinesService,
  ) {
    waitingLines?.register('opencode', this.agentOperations);
  }

  registerConfigSyncedBroadcaster(broadcaster: (agentId: string) => void): void {
    this.configSyncedBroadcaster = broadcaster;
  }

  async get(agentId: string): Promise<AgentOpencodeConfigResponseDto> {
    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    const secrets = parseSecrets(agent.opencodeUserSecrets);

    return {
      config: agent.opencodeUserConfig ?? {},
      overrides: agent.opencodeUserOverrides ?? {},
      secretKeys: Object.keys(secrets),
      updatedAt: agent.updatedAt,
      ...(this.agentEgress ? { egress: await this.agentEgress.describe(agent) } : {}),
    };
  }

  async put(agentId: string, dto: UpsertAgentOpencodeConfigDto): Promise<AgentOpencodeConfigResponseDto> {
    assertNoCredentialKeysInConfig(dto.config ?? undefined);
    assertNoCredentialKeysInConfig(dto.overrides ?? undefined);

    try {
      assertValidPlatformSecurityConfig(dto.config ?? undefined);
      assertValidPlatformSecurityConfig(dto.overrides ?? undefined);
    } catch (error) {
      if (error instanceof OpencodeConfigValidationError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }

    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    // Defense in depth when called without controller parents: heal stored overlays too,
    // strip mismatched registry claims, then enforce against this layer's allow/deny lists.
    const nextConfig = stripMismatchedMcpRegistryClaims(
      dto.config !== undefined ? (dto.config as JsonObject) : ((agent.opencodeUserConfig as JsonObject) ?? {}),
    );
    const nextOverrides = stripMismatchedMcpRegistryClaims(
      dto.overrides !== undefined ? (dto.overrides as JsonObject) : ((agent.opencodeUserOverrides as JsonObject) ?? {}),
    );
    const composed = composeLayerOverlay(nextConfig, nextOverrides);
    const context = buildAllowDenyContext(composed, []);
    const sanitizedConfig = enforceAllowDenyOnOverlay(nextConfig, context, {
      seedMissingInheritedDisables: true,
    });
    const sanitizedOverrides = enforceAllowDenyOnOverlay(nextOverrides, context, {
      seedMissingInheritedDisables: false,
    });
    const patch: Partial<typeof agent> = {
      opencodeUserConfig: sanitizedConfig,
      opencodeUserOverrides: sanitizedOverrides,
    };

    if (dto.secrets !== undefined) {
      const next = applySecretsPatch(parseSecrets(agent.opencodeUserSecrets), dto.secrets) ?? {};

      patch.opencodeUserSecrets = Object.keys(next).length ? JSON.stringify(next) : null;
    }

    const saved = await this.agentsRepository.update(agentId, patch);
    const secrets = parseSecrets(saved.opencodeUserSecrets);

    return {
      config: saved.opencodeUserConfig ?? {},
      overrides: saved.opencodeUserOverrides ?? {},
      secretKeys: Object.keys(secrets),
      updatedAt: saved.updatedAt,
      ...(this.agentEgress ? { egress: await this.agentEgress.describe(saved) } : {}),
    };
  }

  /**
   * Push effective config + secrets into the OpenCode worker.
   * Returns structured success/failure (never silent `{ ok: true }` on skip/error).
   */
  async syncEffective(
    agentId: string,
    effective: Record<string, unknown>,
    parentSecrets: Record<string, string> = {},
    platformPolicy?: SyncAgentPlatformPolicyDto,
  ): Promise<OpencodeSyncEffectiveResult> {
    const progressRef: ConfigSyncProgressRef = {};

    try {
      let result: OpencodeSyncEffectiveResult;

      try {
        result = await this.agentOperations.run(agentId, OPENCODE_SYNC_QUEUE_WAIT_MS, () =>
          this.syncEffectiveInternal(agentId, effective, parentSecrets, progressRef, platformPolicy),
        );
      } catch (error) {
        if (!(error instanceof OpencodeAgentBusyError)) {
          throw error;
        }

        // Stays pending on the controller and is retried.
        result = { ok: false, defer: true, error: error.message };
      }

      if (result.ok) {
        progressRef.tracker?.complete();
        this.configSyncedBroadcaster?.(agentId);
        // Names of instructions / skills / MCP servers / commands: implicit context of the environment's prompts.
        void this.graphReferences?.captureImplicitContext(agentId, effective);
      } else {
        progressRef.tracker?.fail(result.error ?? 'OpenCode config sync failed');
      }

      return result;
    } catch (error) {
      progressRef.tracker?.fail(error);

      throw error;
    }
  }

  private async syncEffectiveInternal(
    agentId: string,
    effective: Record<string, unknown>,
    parentSecrets: Record<string, string>,
    progressRef: ConfigSyncProgressRef,
    platformPolicy?: SyncAgentPlatformPolicyDto,
  ): Promise<OpencodeSyncEffectiveResult> {
    assertNoCredentialKeysInConfig(effective);

    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      return { ok: false, error: `Agent with ID '${agentId}' not found` };
    }

    if (!agent.containerId) {
      return { ok: false, defer: true, error: 'no running container' };
    }

    const agentSecrets = parseSecrets(agent.opencodeUserSecrets);
    // Agent-layer secrets win over workspace/global for the same key.
    const secrets = { ...parentSecrets, ...agentSecrets };
    // Prepare once and reuse for container Env, auth.set, and OpenCode PATCH so allow/deny
    // filtering applies before any container-side side effects.
    // Strip registry first: manager has no catalog, so catalog identity is fail-closed here.
    // Controller mergeEffectiveForSync already verified transports before sending wire payloads.
    const prepared = prepareConfigForSync(stripAllMcpRegistryClaims(effective as JsonObject));

    try {
      progressRef.agentName = agent.name;

      // Platform security policy (layered agent configuration → Security). Message filters take effect
      // immediately; the egress guard is created / updated before the container environment is applied
      // so a topology change (joining the guard namespace) happens in the same recreate.
      if (platformPolicy?.messageFilters !== undefined) {
        await this.messageFilters?.store(agentId, platformPolicy.messageFilters);
      }

      let egressPlan: AgentEgressApplyResult | undefined;

      if (this.agentEgress && (platformPolicy?.egress !== undefined || agent.egressGuardContainerId)) {
        egressPlan = await this.agentEgress.applyPolicyForAgent(
          agentId,
          platformPolicy?.egress !== undefined ? normalizeEffectiveEgressPolicy(platformPolicy.egress) : undefined,
          secrets,
        );
      }

      const envResult = await this.applyEnvSecretsToContainer(
        agentId,
        agent.containerId,
        secrets,
        prepared,
        progressRef,
        egressPlan,
      );

      if (!envResult.ok) {
        return envResult;
      }

      let containerId = envResult.containerId ?? agent.containerId;

      if (envResult.recreated || envResult.restarted) {
        this.clientFactory.invalidate(agentId);
        this.agentRuntimeRefresh?.invalidateConnections(agentId);
        progressRef.tracker?.advance('waitingForHealthy');
        await this.clientFactory.waitForHealthy(agentId, containerId);

        // A recreated container lost the Git credential files from its writable layer.
        if (envResult.recreated) {
          progressRef.tracker?.advance('restoringGitCredentials');
          await this.agentRuntimeRefresh?.restoreGitCredentials(agentId, containerId);
        }

        progressRef.tracker?.advance('finalizing');
        const refreshed = await this.agentsRepository.findById(agentId);

        containerId = refreshed?.containerId ?? containerId;
        await this.agentRuntimeRefresh?.reattachWatchers(agentId);
      }

      await this.ensurePlatformAutomationSkillFiles(containerId);
      await this.ensurePlatformPlanSkillFiles(containerId);

      const client = await this.clientFactory.getClient(agentId, containerId);
      const authSecrets = resolveProviderAuthSecrets(secrets, prepared);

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

          return { ok: false, error: `auth.set failed for ${providerId}: ${message}` };
        }
      }

      // Durable agent settings live in OpenCode global config (`~/.config/opencode`).
      // SDK `config.update` targets `/config` (project), which does not persist for workers.
      // Inject MCP secrets after assert so stored overlays never hold credential-like keys.
      // PATCH merges mcp keys and rejects null deletes — tombstone removed servers with { enabled: false }.
      const securedWire = injectMcpSecretsIntoWire(structuredClone(prepared) as JsonObject, secrets) as JsonObject;
      // Platform context MCP server (worker image ≥ context-mcp label). Injected after allow/deny + secrets so
      // overlays can neither remove nor spoof it; when unavailable the tombstone pass disables a stale entry.
      const contextMcpOptions = await this.contextMcp?.buildWireOptions(agentId, containerId).catch(() => null);
      const wireConfig = contextMcpOptions ? injectPlatformContextMcpWire(securedWire, contextMcpOptions) : securedWire;
      const currentGlobal = await this.fetchOpenCodeJson<Record<string, unknown>>(
        agentId,
        containerId,
        '/global/config',
        {
          method: 'GET',
        },
      );
      const currentMcp =
        currentGlobal?.['mcp'] && typeof currentGlobal['mcp'] === 'object' && !Array.isArray(currentGlobal['mcp'])
          ? (currentGlobal['mcp'] as JsonObject)
          : null;
      const reconciledWire = applyMcpRemovalTombstones(wireConfig, currentMcp);
      const patched = await this.patchGlobalConfig(agentId, containerId, reconciledWire, currentGlobal);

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

      this.contextMcp?.invalidate(agentId);

      if (egressPlan && !egressPlan.ok) {
        // Everything else was applied; surface the egress failure so the controller retries / notifies.
        return { ok: false, error: `Egress policy not applied: ${egressPlan.error ?? 'unknown error'}` };
      }

      const unavailableModels = await this.findUnofferedWhitelistedModels(agentId, containerId, reconciledWire);

      return unavailableModels.length > 0 ? { ok: true, unavailableModels } : { ok: true };
    } catch (error) {
      const message = formatOpenCodeError(error);

      this.logger.warn(`OpenCode config sync failed for ${agentId}: ${message}`);

      return { ok: false, error: message };
    }
  }

  /** Install the platform ticket-automation skill so OpenCode can load it regardless of UI overlays. */
  private async ensurePlatformAutomationSkillFiles(containerId: string): Promise<void> {
    const dir = AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR;
    const filePath = `${dir}/SKILL.md`;
    const base64 = Buffer.from(AGENSTRA_TICKET_AUTOMATION_SKILL_MD, 'utf8').toString('base64');

    // Validate ancestors top-down before touching the formerly worker-owned skill directory.
    // Once its parent is trusted, taking ownership and atomically replacing the file cannot follow worker links.
    await this.dockerService.sendCommandToContainer(
      containerId,
      [
        '/usr/bin/env',
        '-i',
        'PATH=/usr/bin:/bin',
        '/bin/sh',
        '-c',
        `set -eu
for parent in /opt /opt/agenstra /opt/agenstra/skills; do
  if [ -L "$parent" ]; then
    printf 'Unsafe platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
  if [ ! -e "$parent" ]; then
    # Platform skill installs run concurrently: another install may create it first (validated below).
    mkdir -m 755 -- "$parent" 2>/dev/null || [ -d "$parent" ]
  fi
  if [ -L "$parent" ]; then
    printf 'Unsafe platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
  owner=$(stat -c %u -- "$parent")
  mode=$(stat -c %a -- "$parent")
  if [ ! -d "$parent" ] || [ "$owner" != 0 ] || [ "$((0$mode & 022))" -ne 0 ]; then
    printf 'Untrusted platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
done
dir=${JSON.stringify(dir)}
if [ -L "$dir" ] || { [ -e "$dir" ] && [ ! -d "$dir" ]; }; then
  printf 'Unsafe platform skill directory: %s\\n' "$dir" >&2
  exit 1
fi
install -d -m 755 -o root -g root -- "$dir"
tmp=$(mktemp "$dir/.SKILL.md.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
printf '%s' ${JSON.stringify(base64)} | base64 -d > "$tmp"
chmod 644 -- "$tmp"
mv -fT -- "$tmp" ${JSON.stringify(filePath)}`,
      ],
      undefined,
      true,
      { user: '0' },
    );
  }

  /** Install the platform chat-plan skill so OpenCode can load it regardless of UI overlays. */
  private async ensurePlatformPlanSkillFiles(containerId: string): Promise<void> {
    const filePath = `${AGENSTRA_CHAT_PLAN_SKILL_ABS_DIR}/SKILL.md`;

    try {
      await this.installPlatformSkillFile(
        containerId,
        filePath,
        ['/opt', '/opt/agenstra', '/opt/agenstra/skills'],
        AGENSTRA_CHAT_PLAN_SKILL_MD,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.warn(`Failed to install platform plan skill at ${filePath}: ${message}`);
    }
  }

  private async installPlatformSkillFile(
    containerId: string,
    filePath: string,
    parents: string[],
    skillMarkdown: string,
  ): Promise<void> {
    const dir = filePath.slice(0, filePath.lastIndexOf('/'));
    const base64 = Buffer.from(skillMarkdown, 'utf8').toString('base64');
    const parentList = parents.map((parent) => JSON.stringify(parent)).join(' ');

    await this.dockerService.sendCommandToContainer(
      containerId,
      [
        '/usr/bin/env',
        '-i',
        'PATH=/usr/bin:/bin',
        '/bin/sh',
        '-c',
        `set -eu
for parent in ${parentList}; do
  if [ -L "$parent" ]; then
    printf 'Unsafe platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
  if [ ! -e "$parent" ]; then
    # Platform skill installs run concurrently: another install may create it first (validated below).
    mkdir -m 755 -- "$parent" 2>/dev/null || [ -d "$parent" ]
  fi
  if [ -L "$parent" ]; then
    printf 'Unsafe platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
  owner=$(stat -c %u -- "$parent")
  mode=$(stat -c %a -- "$parent")
  if [ ! -d "$parent" ] || [ "$owner" != 0 ] || [ "$((0$mode & 022))" -ne 0 ]; then
    printf 'Untrusted platform skill ancestor: %s\\n' "$parent" >&2
    exit 1
  fi
done
dir=${JSON.stringify(dir)}
if [ -L "$dir" ] || { [ -e "$dir" ] && [ ! -d "$dir" ]; }; then
  printf 'Unsafe platform skill directory: %s\\n' "$dir" >&2
  exit 1
fi
install -d -m 755 -o root -g root -- "$dir"
tmp=$(mktemp "$dir/.SKILL.md.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
printf '%s' ${JSON.stringify(base64)} | base64 -d > "$tmp"
chmod 644 -- "$tmp"
mv -fT -- "$tmp" ${JSON.stringify(filePath)}`,
      ],
      undefined,
      true,
      { user: '0' },
    );
  }

  /**
   * Apply network proxy/CA secrets, provider credential env vars, and MCP secretEnv
   * via Docker Env. Inline PEM CA material is written to a file; env points at that path.
   * Provider env names come from `providers`/`provider` `env` arrays (e.g. AZURE_RESOURCE_NAME).
   * MCP env names come from `mcp`/`mcp.servers` `secretEnv` arrays.
   */
  private async applyEnvSecretsToContainer(
    agentId: string,
    containerId: string,
    secrets: Record<string, string>,
    effective: Record<string, unknown>,
    progressRef: ConfigSyncProgressRef = {},
    egressPlan?: AgentEgressApplyResult,
  ): Promise<OpencodeSyncEffectiveResult & { containerId?: string; recreated?: boolean; restarted?: boolean }> {
    const network = extractNetworkSecrets(secrets);
    const providerEnv = extractProviderEnvSecrets(secrets, effective as Record<string, unknown>);
    const mcpEnv = extractMcpEnvSecrets(secrets, effective as Record<string, unknown>);
    const desiredEnv: Record<string, string | undefined> = {
      HTTP_PROXY: undefined,
      HTTPS_PROXY: undefined,
      NO_PROXY: undefined,
      NODE_EXTRA_CA_CERTS: undefined,
    };

    for (const key of [...providerEnv.managedKeys, ...mcpEnv.managedKeys]) {
      if (isContainerEnvName(key)) {
        desiredEnv[key] = undefined;
      }
    }

    for (const [key, value] of [
      ...Object.entries(network),
      ...Object.entries(providerEnv.values),
      ...Object.entries(mcpEnv.values),
    ]) {
      if (isContainerEnvName(key)) {
        desiredEnv[key] = value;
      }
    }

    // While an egress guard enforces, every proxy variable points at the guard's explicit proxy
    // (the configured upstream proxy is chained by the guard instead).
    for (const [key, value] of Object.entries(egressPlan?.proxyEnv ?? {})) {
      desiredEnv[key] = value;
    }

    if (desiredEnv.NODE_EXTRA_CA_CERTS && isPemCertificateMaterial(desiredEnv.NODE_EXTRA_CA_CERTS)) {
      try {
        const home = await this.dockerService.getContainerHomeDirectory(containerId);
        const certPath = `${home.replace(/\/$/, '')}/${NETWORK_CA_CERT_RELATIVE_PATH}`;
        const certDir = certPath.slice(0, certPath.lastIndexOf('/'));
        const pem = desiredEnv.NODE_EXTRA_CA_CERTS;
        const base64Content = Buffer.from(pem, 'utf-8').toString('base64');

        await this.dockerService.sendCommandToContainer(containerId, `mkdir -p ${escapeForShell(certDir)}`);
        // PEM travels on stdin, never in argv (process listings, exec logs).
        await this.dockerService.sendCommandToContainer(
          containerId,
          ['sh', '-c', `base64 -d > ${escapeForShell(certPath)}`],
          base64Content,
        );
        desiredEnv.NODE_EXTRA_CA_CERTS = certPath;
      } catch (error: unknown) {
        const err = error as { message?: string };

        return { ok: false, error: `Failed to write CA cert: ${err.message ?? 'unknown'}` };
      }
    }

    // Agent-level environment variables stay authoritative; their keys only get a new fallback value.
    return await withAgentEnvironmentLock(agentId, () =>
      this.applyShieldedEnvToContainer(agentId, containerId, desiredEnv, progressRef, egressPlan?.joinGuardId),
    );
  }

  private async applyShieldedEnvToContainer(
    agentId: string,
    containerId: string,
    requestedEnv: Record<string, string | undefined>,
    progressRef: ConfigSyncProgressRef,
    joinGuardId?: string,
  ): Promise<OpencodeSyncEffectiveResult & { containerId?: string; recreated?: boolean; restarted?: boolean }> {
    const agent = await this.agentsRepository.findById(agentId);
    const shielded = shieldAgentEnvironmentVariables(
      requestedEnv,
      parseAgentEnvironmentBaseline(agent?.environmentVariableBaseline),
    );
    const desiredEnv = shielded.env;

    if (shielded.baselineChanged && shielded.baseline) {
      await this.agentsRepository.update(agentId, {
        environmentVariableBaseline: serializeAgentEnvironmentBaseline(shielded.baseline),
      });
    }

    const currentEnv = await this.dockerService.getContainerEnvironmentMap(containerId);
    let changed = false;

    for (const key of Object.keys(desiredEnv)) {
      const next = desiredEnv[key];
      const current = currentEnv[key];

      if (next === undefined) {
        if (current !== undefined) {
          changed = true;
        }
      } else if (current !== next) {
        changed = true;
      }
    }

    if (joinGuardId) {
      // Joining the egress guard namespace is a network-mode change: always a recreate.
      changed = true;
    }

    if (!changed) {
      return { ok: true, containerId, recreated: false };
    }

    try {
      // Containers with the mounted environment are restarted in place; legacy ones are recreated once.
      const strategy = joinGuardId
        ? 'recreate'
        : await this.dockerService.getEnvironmentApplyStrategy(containerId, ...isolationRuntimeArgs(agent));

      progressRef.tracker = this.environmentProgress?.start({
        agentId,
        agentName: progressRef.agentName ?? agentId,
        operation: 'update',
        steps:
          strategy === 'restart'
            ? CONFIG_SYNC_RESTART_ENVIRONMENT_PROGRESS_STEPS
            : CONFIG_SYNC_ENVIRONMENT_PROGRESS_STEPS,
      });
      progressRef.tracker?.advance(strategy === 'restart' ? 'restartingContainer' : 'recreatingContainer');
      const newContainerId = await this.dockerService.updateContainer(containerId, {
        env: desiredEnv,
        ...isolationRuntimeOptions(agent),
        ...(joinGuardId ? { sharedNetworkContainerId: joinGuardId, capDrop: [...EGRESS_GUARDED_AGENT_CAP_DROP] } : {}),
      });

      if (newContainerId !== containerId) {
        await this.agentsRepository.update(agentId, { containerId: newContainerId });
      }

      this.logger.log(`Applied env secrets for agent ${agentId} (container ${containerId} -> ${newContainerId})`);

      return newContainerId === containerId
        ? { ok: true, containerId, restarted: true }
        : { ok: true, containerId: newContainerId, recreated: true };
    } catch (error: unknown) {
      const err = error as { message?: string };

      return { ok: false, error: `Failed to apply env secrets: ${err.message ?? 'unknown'}` };
    }
  }

  /**
   * Lists slash-invokable commands from the running OpenCode worker (`GET /command`).
   * Includes config commands, built-ins (`init`, `review`), discovered skills, and MCP prompts.
   */
  async listCommands(agentId: string): Promise<OpencodeCommandsListResponseDto> {
    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      return { commands: [] };
    }

    const { baseUrl, authorization } = await this.clientFactory.resolveConnection(agentId, agent.containerId);
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/command`, {
      method: 'GET',
      signal: AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
      headers: { Authorization: authorization, Accept: 'application/json' },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');

      throw new Error(`Failed to list OpenCode commands (${response.status}): ${body || response.statusText}`);
    }

    const data = (await response.json()) as unknown;
    const rows = Array.isArray(data) ? data : [];
    const commands: OpencodeCommandInfoDto[] = [];

    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        continue;
      }

      const entry = row as Record<string, unknown>;
      const name = typeof entry['name'] === 'string' ? entry['name'].trim() : '';

      if (!name) {
        continue;
      }

      const rawSource = entry['source'];
      const source = rawSource === 'command' || rawSource === 'mcp' || rawSource === 'skill' ? rawSource : undefined;

      commands.push({
        name,
        description: typeof entry['description'] === 'string' ? entry['description'] : undefined,
        agent: typeof entry['agent'] === 'string' ? entry['agent'] : undefined,
        model: typeof entry['model'] === 'string' ? entry['model'] : undefined,
        subtask: entry['subtask'] === true || entry['subagent'] === true,
        source,
      });
    }

    commands.sort((a, b) => a.name.localeCompare(b.name));

    return { commands };
  }

  /**
   * Lists live MCP server statuses from the running OpenCode worker (`GET /mcp`).
   * Statuses include `needs_auth` / `needs_client_registration` for interactive OAuth.
   */
  async listMcpStatuses(agentId: string): Promise<OpencodeMcpStatusListResponseDto> {
    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      return { servers: [] };
    }

    const data = await this.fetchOpenCodeJson<Record<string, unknown>>(agentId, agent.containerId, '/mcp', {
      method: 'GET',
    });

    return { servers: this.mapMcpStatusRecord(data) };
  }

  /**
   * Starts MCP OAuth (`POST /mcp/{name}/auth`). Returns a browser authorization URL.
   * When `redirectUri` is provided, patches OpenCode MCP oauth.redirectUri first so the IdP
   * returns to the controller public callback (not 127.0.0.1:19876 inside Docker).
   * Waits for a running config sync of the agent (409 when that takes too long).
   */
  async startMcpAuth(agentId: string, name: string, redirectUri?: string): Promise<OpencodeMcpAuthStartResponseDto> {
    return await this.runAgentOperation(agentId, async () => {
      const { containerId } = await this.requireRunningAgent(agentId);

      if (redirectUri?.trim()) {
        await this.patchMcpOAuthRedirectUri(agentId, containerId, name, redirectUri.trim());
      }

      const encoded = encodeURIComponent(name);
      const data = await this.fetchOpenCodeJson<{ authorizationUrl?: string; oauthState?: string }>(
        agentId,
        containerId,
        `/mcp/${encoded}/auth`,
        { method: 'POST' },
      );
      const authorizationUrl = typeof data.authorizationUrl === 'string' ? data.authorizationUrl.trim() : '';

      if (!authorizationUrl) {
        throw new BadRequestException('OpenCode did not return an MCP authorization URL');
      }

      return {
        authorizationUrl,
        oauthState: typeof data.oauthState === 'string' ? data.oauthState : undefined,
      };
    });
  }

  /**
   * Ensure OpenCode MCP remote oauth.redirectUri points at the Agenstra public callback
   * before auth.start (OpenCode embeds this in the authorization request).
   */
  private async patchMcpOAuthRedirectUri(
    agentId: string,
    containerId: string,
    name: string,
    redirectUri: string,
  ): Promise<void> {
    const current = await this.fetchOpenCodeJson<Record<string, unknown>>(agentId, containerId, '/global/config', {
      method: 'GET',
    });
    const mcpRaw = current?.['mcp'];
    const mcp =
      mcpRaw && typeof mcpRaw === 'object' && !Array.isArray(mcpRaw) ? { ...(mcpRaw as Record<string, unknown>) } : {};
    // Own keys only: `name` comes from the URL, and inherited keys (`__proto__`, `constructor`) are no MCP servers.
    const existing = Object.hasOwn(mcp, name) ? mcp[name] : undefined;

    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
      throw new BadRequestException(`MCP server '${name}' is not present in the OpenCode worker config`);
    }

    const entry = { ...(existing as Record<string, unknown>) };
    const oauthRaw = entry['oauth'];
    const oauth =
      oauthRaw && typeof oauthRaw === 'object' && !Array.isArray(oauthRaw)
        ? { ...(oauthRaw as Record<string, unknown>) }
        : {};

    oauth['redirectUri'] = redirectUri;
    entry['oauth'] = oauth;
    // `name` comes from the URL: rebuild the map from own entries instead of assigning a computed property.
    const nextMcp = Object.fromEntries([...Object.entries(mcp).filter(([key]) => key !== name), [name, entry]]);
    // Waits for OpenCode's instance reload: `POST /mcp/{name}/auth` must not reach the old instance, which still has
    // the default redirect URI (127.0.0.1:19876) and is being disposed.
    const patched = await this.patchGlobalConfig(agentId, containerId, { mcp: nextMcp }, current);

    if (!patched.ok) {
      throw new BadRequestException(
        `OpenCode MCP request failed (${patched.status}): ${patched.bodyText || patched.statusText}`,
      );
    }
  }

  /**
   * Completes MCP OAuth with the authorization code (`POST /mcp/{name}/auth/callback`).
   */
  async completeMcpAuth(agentId: string, name: string, code: string): Promise<OpencodeMcpServerStatusDto> {
    return await this.runAgentOperation(agentId, async () => {
      const { containerId } = await this.requireRunningAgent(agentId);
      const encoded = encodeURIComponent(name);
      const data = await this.fetchOpenCodeJson<Record<string, unknown>>(
        agentId,
        containerId,
        `/mcp/${encoded}/auth/callback`,
        {
          method: 'POST',
          body: JSON.stringify({ code }),
          headers: { 'Content-Type': 'application/json' },
        },
      );

      return this.mapSingleMcpStatus(name, data);
    });
  }

  /**
   * Removes stored MCP OAuth credentials (`DELETE /mcp/{name}/auth`).
   */
  async removeMcpAuth(agentId: string, name: string): Promise<{ success: true }> {
    return await this.runAgentOperation(agentId, async () => {
      const { containerId } = await this.requireRunningAgent(agentId);
      const encoded = encodeURIComponent(name);

      await this.fetchOpenCodeJson<unknown>(agentId, containerId, `/mcp/${encoded}/auth`, {
        method: 'DELETE',
      });

      return { success: true as const };
    });
  }

  /**
   * Runs an MCP authorization call after earlier config syncs / authorization calls of the agent (see
   * {@link agentOperations}); refuses with 409 when they take longer than `OPENCODE_AGENT_OPERATION_WAIT_MS`.
   */
  private async runAgentOperation<T>(agentId: string, operation: () => Promise<T>): Promise<T> {
    const waitMs = readOpencodeAgentOperationWaitMs();

    try {
      return await this.agentOperations.run(agentId, waitMs, operation);
    } catch (error) {
      if (error instanceof OpencodeAgentBusyError) {
        throw new ConflictException(error.message);
      }

      throw error;
    }
  }

  /**
   * `PATCH /global/config`, then, when the config really changed, wait until OpenCode disposed its instances: it
   * answers the PATCH first and disposes them in the background, and until then requests still reach the old
   * instance with the old config. The new instance is bootstrapped right away (not awaited).
   */
  private async patchGlobalConfig(
    agentId: string,
    containerId: string,
    body: unknown,
    before: unknown,
  ): Promise<GlobalConfigPatchResult> {
    const { baseUrl, authorization } = await this.clientFactory.resolveConnection(agentId, containerId);
    const client = await this.clientFactory.getClient(agentId, containerId).catch(() => null);
    // Subscribe before the PATCH so the disposal event cannot be missed.
    const watch = client ? await watchOpencodeGlobalDisposed(client).catch(() => null) : null;

    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/global/config`, {
        method: 'PATCH',
        signal: AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
        headers: {
          Authorization: authorization,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');

        return { ok: false, status: response.status, statusText: response.statusText, bodyText };
      }

      await response.body?.cancel().catch(() => undefined);

      // OpenCode only reloads when the stored config changed (an identical PATCH keeps the instances).
      const after = await this.fetchOpenCodeJson<unknown>(agentId, containerId, '/global/config', {
        method: 'GET',
      }).catch(() => undefined);
      const applied: GlobalConfigPatchResult = { ok: true, status: response.status, statusText: '', bodyText: '' };

      if (after !== undefined && isDeepStrictEqual(after, before)) {
        return applied;
      }

      const timeoutMs = readOpencodeConfigReloadTimeoutMs();

      if (!watch) {
        this.logger.warn(`OpenCode event stream of agent ${agentId} unavailable; not waiting for the config reload`);
      } else if (!(await watch.waitForDisposed(timeoutMs))) {
        this.logger.warn(`OpenCode did not reload the instances of agent ${agentId} within ${timeoutMs} ms`);
      }

      this.clientFactory.reloadInstance(agentId, containerId);

      return applied;
    } finally {
      watch?.close();
    }
  }

  /**
   * Whitelisted models the reloaded OpenCode instance does not offer (deprecated / alpha in its models.dev catalog,
   * or a provider it cannot use). Best effort: a failed check reports nothing and never fails the sync.
   */
  private async findUnofferedWhitelistedModels(agentId: string, containerId: string, wire: unknown): Promise<string[]> {
    if (whitelistedModelRefs(wire).length === 0) {
      return [];
    }

    try {
      const providers = await this.fetchOpenCodeJson<unknown>(agentId, containerId, '/config/providers', {
        method: 'GET',
      });
      const unavailable = unofferedWhitelistedModels(wire, providers);

      if (unavailable.length > 0) {
        this.logger.warn(`OpenCode of agent ${agentId} does not offer whitelisted models: ${unavailable.join(', ')}`);
      }

      return unavailable;
    } catch (error) {
      this.logger.debug(
        `Could not check the models OpenCode offers for agent ${agentId}: ${formatOpenCodeError(error)}`,
      );

      return [];
    }
  }

  private async requireRunningAgent(agentId: string): Promise<{ containerId: string }> {
    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      throw new BadRequestException(`Agent '${agentId}' is not running`);
    }

    return { containerId: agent.containerId };
  }

  private async fetchOpenCodeJson<T>(
    agentId: string,
    containerId: string,
    path: string,
    init: RequestInit,
  ): Promise<T> {
    const { baseUrl, authorization } = await this.clientFactory.resolveConnection(agentId, containerId);
    const headers = new Headers(init.headers);

    headers.set('Authorization', authorization);
    headers.set('Accept', 'application/json');

    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const detail = body || response.statusText;

      throw new BadRequestException(`OpenCode MCP request failed (${response.status}): ${detail}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text().catch(() => '');

    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }

  private mapMcpStatusRecord(data: Record<string, unknown> | null | undefined): OpencodeMcpServerStatusDto[] {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return [];
    }

    const servers: OpencodeMcpServerStatusDto[] = [];

    for (const [name, raw] of Object.entries(data)) {
      // The platform context server is managed by Agenstra, not part of the user's MCP configuration.
      if (!name.trim() || isPlatformContextMcpServerKey(name)) {
        continue;
      }

      servers.push(this.mapSingleMcpStatus(name, raw));
    }

    servers.sort((a, b) => a.name.localeCompare(b.name));

    return servers;
  }

  private mapSingleMcpStatus(name: string, raw: unknown): OpencodeMcpServerStatusDto {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { name, status: 'failed', error: 'Invalid MCP status payload' };
    }

    const entry = raw as Record<string, unknown>;
    const status = entry['status'];

    if (
      status === 'connected' ||
      status === 'disabled' ||
      status === 'failed' ||
      status === 'needs_auth' ||
      status === 'needs_client_registration'
    ) {
      return {
        name,
        status,
        error: typeof entry['error'] === 'string' ? entry['error'] : undefined,
      };
    }

    return {
      name,
      status: 'failed',
      error: typeof entry['error'] === 'string' ? entry['error'] : `Unknown MCP status: ${String(status)}`,
    };
  }

  /**
   * Lists effective OpenCode agents (primary + subagents) from the running worker.
   */
  async listAgents(agentId: string): Promise<OpencodeAgentsListResponseDto> {
    const agent = await this.agentsRepository.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      return { agents: [] };
    }

    const client = await this.clientFactory.getClient(agentId, agent.containerId);

    if (!client.app?.agents) {
      this.logger.debug(`OpenCode client for ${agentId} has no app.agents; returning empty list`);

      return { agents: [] };
    }

    const result = await client.app.agents();

    if (result.error) {
      const err = result.error as { message?: string };

      throw new Error(err.message ?? 'Failed to list OpenCode agents');
    }

    const agents = (result.data ?? []).map(
      (item: OpenCodeAgentInfo): OpencodeAgentInfoDto => ({
        name: item.name,
        description: item.description,
        mode: item.mode,
        builtIn: item.builtIn,
        prompt: item.prompt,
        model: item.model,
        temperature: item.temperature,
        color: item.color,
      }),
    );

    return { agents };
  }
}
