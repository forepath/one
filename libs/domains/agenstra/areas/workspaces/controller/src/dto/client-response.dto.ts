import type { WorkspaceAnswer, WorkspaceHostConfiguration } from '@agenstra/workspaces-api';
import type { AuthenticationType } from '@forepath/identity/backend';

import type { ClientIsolationSummaryDto } from './client-isolation.dto';

/** A workspace without its credentials. */
export class ClientResponseDto implements WorkspaceAnswer {
  id!: string;
  name!: string;
  description?: string;
  endpoint!: string;
  authenticationType!: AuthenticationType;
  /** The private key never leaves the server. */
  mtlsCertificate?: { fingerprint256: string; commonName?: string; validTo: string };
  config?: WorkspaceHostConfiguration;
  isolation?: ClientIsolationSummaryDto;
  isAutoProvisioned!: boolean;
  canManageWorkspaceConfiguration!: boolean;
  /**
   * Only for administrators: how many other workspaces use the same agent manager. Their environments can read each
   * other's files, so above 0 the workspace is no trust domain of its own.
   */
  sharedManagerWorkspaceCount?: number;
  createdAt!: Date;
  updatedAt!: Date;
  /** To be sent back in the header `X-Entry-Version` when saving or deleting. */
  version!: string;
}
