import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/** read = networks and state of the caller, write = their changes, admin = every network. */
export const INTERCONNECT_SCOPES = defineScopes('interconnect', ['read', 'write', 'admin']);
