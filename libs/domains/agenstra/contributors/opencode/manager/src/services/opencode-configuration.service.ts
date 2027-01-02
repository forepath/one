import {
  AGENT_EGRESS,
  AGENT_RECORDS,
  type AgentAssistantConfiguration,
  type AgentEgressApi,
  type AgentRecordsApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import {
  applySecretsPatch,
  assertNoCredentialKeysInConfig,
  assertValidPlatformSecurityConfig,
  buildAllowDenyContext,
  composeLayerOverlay,
  enforceAllowDenyOnOverlay,
  type JsonObject,
  OpencodeConfigValidationError,
} from '@forepath/agenstra/shared/util-opencode-config';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { AgentOpencodeConfigResponseDto, UpsertAgentOpencodeConfigDto } from '../dto/agent-opencode-config.dto';
import { stripMismatchedMcpRegistryClaims } from '../utils/mcp-registry.utils';
import { parseSecrets } from '../utils/opencode-secrets.utils';

/** The configuration that users have saved for one environment. */
@Injectable()
export class OpenCodeConfigurationService {
  constructor(
    @Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi,
    @Inject(AGENT_EGRESS) private readonly egress: AgentEgressApi,
  ) {}

  async get(agentId: string): Promise<AgentOpencodeConfigResponseDto> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    const secrets = parseSecrets(agent.assistantUserSecrets);

    return {
      config: agent.assistantUserConfig ?? {},
      overrides: agent.assistantUserOverrides ?? {},
      secretKeys: Object.keys(secrets),
      updatedAt: agent.updatedAt,
      egress: await this.egress.describeAgent(agentId),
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

    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    // Defense in depth when called without controller parents: heal stored overlays too,
    // strip mismatched registry claims, then enforce against this layer's allow/deny lists.
    const nextConfig = stripMismatchedMcpRegistryClaims(
      dto.config !== undefined ? (dto.config as JsonObject) : ((agent.assistantUserConfig as JsonObject) ?? {}),
    );
    const nextOverrides = stripMismatchedMcpRegistryClaims(
      dto.overrides !== undefined
        ? (dto.overrides as JsonObject)
        : ((agent.assistantUserOverrides as JsonObject) ?? {}),
    );
    const composed = composeLayerOverlay(nextConfig, nextOverrides);
    const context = buildAllowDenyContext(composed, []);
    const sanitizedConfig = enforceAllowDenyOnOverlay(nextConfig, context, {
      seedMissingInheritedDisables: true,
    });
    const sanitizedOverrides = enforceAllowDenyOnOverlay(nextOverrides, context, {
      seedMissingInheritedDisables: false,
    });
    const patch: AgentAssistantConfiguration = {
      assistantUserConfig: sanitizedConfig,
      assistantUserOverrides: sanitizedOverrides,
    };

    if (dto.secrets !== undefined) {
      const next = applySecretsPatch(parseSecrets(agent.assistantUserSecrets), dto.secrets) ?? {};

      patch.assistantUserSecrets = Object.keys(next).length ? JSON.stringify(next) : null;
    }

    const saved = await this.agents.update(agentId, patch);
    const secrets = parseSecrets(saved.assistantUserSecrets);

    return {
      config: saved.assistantUserConfig ?? {},
      overrides: saved.assistantUserOverrides ?? {},
      secretKeys: Object.keys(secrets),
      updatedAt: saved.updatedAt,
      egress: await this.egress.describeAgent(agentId),
    };
  }
}
