import type { WorkspaceRecord } from '@agenstra/workspaces-api';
import type { ClientEntity } from '@forepath/identity/backend';

/** Only what other areas may see. The credentials of the agent manager are not part of it. */
export function toWorkspaceRecord({
  id,
  name,
  description,
  endpoint,
  authenticationType,
  userId,
  createdAt,
  updatedAt,
}: ClientEntity): WorkspaceRecord {
  return { id, name, description, endpoint, authenticationType, userId, createdAt, updatedAt };
}
