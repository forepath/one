import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/**
 * read = status, tasks and history of the caller's services, write = their updates, packages and reboots, admin = every
 * service. Not `updates:*`: that is the permission for updates of Decabill itself.
 */
export const UPDATE_MANAGER_SCOPES = defineScopes('system_updates', ['read', 'write', 'admin']);
