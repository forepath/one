import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/** read = state and history of the caller's services, write = their changes, admin = every service. */
export const NETWORK_MANAGER_SCOPES = defineScopes('network', ['read', 'write', 'admin']);
