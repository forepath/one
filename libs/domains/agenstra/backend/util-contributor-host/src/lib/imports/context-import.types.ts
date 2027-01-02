import type { TicketStatus } from '../platform/constants/workspace-records.constants';

import type { ExternalImportKind } from './constants/context-import.constants';

/** An import as the administrators have set it up. */
export interface ContextImportConfigRecord {
  id: string;
  /** Key of the contributor that runs it. */
  provider: string;
  importKind: ExternalImportKind;
  atlassianConnectionId: string;
  /** Workspace that gets the tickets or pages. */
  clientId: string;
  jiraBoardId?: number | null;
  jql?: string | null;
  importTargetTicketStatus: TicketStatus;
  confluenceSpaceKey?: string | null;
  confluenceRootPageId?: string | null;
  cql?: string | null;
  agenstraParentTicketId?: string | null;
  agenstraParentFolderId?: string | null;
}
