import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/** read = catalog and own applications, write = their changes, admin = every application and the repositories. */
export const APP_STORE_SCOPES = defineScopes('applications', ['read', 'write', 'admin']);
