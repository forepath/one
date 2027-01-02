import type { AgentTransport } from '@forepath/agenstra/backend/util-contributor-host';

import { GitRepositorySetupMode } from '../constants/git-repository-setup-mode';

import type { HostIsolationCapabilitiesDto } from './container-isolation.dto';

/**
 * Capabilities advertised for an agent provider type.
 */
export class AgentTypeCapabilities {
  /**
   * Wire transport used for agent messaging (see `AGENT_TRANSPORTS` of the host API).
   */
  transport?: AgentTransport;

  supportsChat!: boolean;
  supportsStreaming!: boolean;
  supportsToolEvents!: boolean;
  supportsQuestions!: boolean;
}

/**
 * Agent type information with identifier, display name, and capabilities.
 */
export class AgentTypeInfo {
  /**
   * The unique type identifier (e.g., 'acme')
   */
  type!: string;

  /**
   * Human-readable display name (e.g., 'Acme')
   */
  displayName!: string;

  /**
   * Feature flags for the provider (chat, streaming, transport, etc.).
   */
  capabilities!: AgentTypeCapabilities;
}

/**
 * DTO for configuration API responses.
 * Contains configuration parameters exposed to clients.
 */
export class ConfigResponseDto {
  gitRepositoryUrl?: string;
  gitRepositorySetupMode?: GitRepositorySetupMode;
  agentTypes!: AgentTypeInfo[];
  /**
   * Container isolation levels this agent manager host can run (from real runtime probes).
   */
  isolation?: HostIsolationCapabilitiesDto;
}
