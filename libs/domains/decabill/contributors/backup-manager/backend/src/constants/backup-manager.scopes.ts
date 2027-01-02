import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

/**
 * read = targets (never their credentials), plans, backups and restores, write = change them, back up now, restore and
 * download the recovery kit (with account confirmation), admin = the backups of every customer.
 */
export const BACKUP_SCOPES = defineScopes('backups', ['read', 'write', 'admin']);
