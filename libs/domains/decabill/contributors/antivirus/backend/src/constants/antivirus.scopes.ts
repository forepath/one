import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/** read = status and scans of the caller's services, write = their scans and actions, admin = every service. */
export const ANTIVIRUS_SCOPES = defineScopes('antivirus', ['read', 'write', 'admin']);
