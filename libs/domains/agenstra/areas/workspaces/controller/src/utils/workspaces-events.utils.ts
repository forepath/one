import type { AgenstraEvent } from '@agenstra/notifications-api';
import type { ClientEntity } from '@forepath/identity/backend';

import type { IsolationChange, IsolationOverride, SandboxCreationFailure } from '../types/workspaces-events.types';

/** Without the credentials of the connection. */
export const toClientEvent = (client: ClientEntity): AgenstraEvent => ({
  clientId: client.id,
  data: {
    id: client.id,
    name: client.name,
    description: client.description ?? null,
    endpoint: client.endpoint,
    authenticationType: client.authenticationType,
    createdAt: client.createdAt instanceof Date ? client.createdAt.toISOString() : client.createdAt,
    updatedAt: client.updatedAt instanceof Date ? client.updatedAt.toISOString() : client.updatedAt,
  },
});

export const toIsolationEvent = (clientId: string, change: IsolationChange): AgenstraEvent => ({
  clientId,
  data: { ...change },
});

export const toIsolationOverrideEvent = (clientId: string, override: IsolationOverride): AgenstraEvent => ({
  clientId,
  data: { ...override },
});

export const toSandboxCreationFailedEvent = (clientId: string, failure: SandboxCreationFailure): AgenstraEvent => ({
  clientId,
  data: { ...failure },
});
