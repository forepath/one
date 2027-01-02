import { defineScopes } from '@forepath/shared/shared/util-contributor-contract';

export const ALERT_SCOPES = defineScopes('alerts', ['read', 'write', 'admin']);
