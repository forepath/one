import { ConfigResponseDto } from '@forepath/agenstra/backend/feature-agent-manager';
import { AuthenticationType } from '@forepath/identity/backend';

import type { ClientIsolationSummaryDto } from './client-isolation.dto';

/**
 * DTO for client API responses.
 * Excludes sensitive information like API key.
 */
export class ClientResponseDto {
  id!: string;
  name!: string;
  description?: string;
  endpoint!: string;
  authenticationType!: AuthenticationType;
  /** Stored client certificate (authentication type `mtls`); the private key is never returned. */
  mtlsCertificate?: { fingerprint256: string; commonName?: string; validTo: string };
  config?: ConfigResponseDto;
  /** Container isolation levels of the workspace host (recommendation, ready levels, revision). */
  isolation?: ClientIsolationSummaryDto;
  isAutoProvisioned!: boolean;
  /** True if the current viewer may change autonomy, env vars, agents, and workspace (client) settings. */
  canManageWorkspaceConfiguration!: boolean;
  /**
   * Administrators only: number of other workspaces whose endpoint is the same agent-manager. Environments on one
   * agent-manager can read each other's workspace files (shared read-only `/opt/workspace` mount), so a value above 0
   * means this workspace is not a separate trust domain. Omitted for other viewers.
   */
  sharedManagerWorkspaceCount?: number;
  createdAt!: Date;
  updatedAt!: Date;
}
