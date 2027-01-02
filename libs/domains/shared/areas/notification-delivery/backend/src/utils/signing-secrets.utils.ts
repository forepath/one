import { randomBytes } from 'crypto';

import type { WebhookEndpointEntity } from '../entities/webhook-endpoint.entity';

export function generateSigningSecret(): string {
  return randomBytes(32).toString('hex');
}

export function activePreviousSecretExpiry(entity: WebhookEndpointEntity): Date | null {
  const expiresAt = entity.previousSigningSecretExpiresAt;

  return entity.previousSigningSecret && expiresAt && expiresAt.getTime() > Date.now() ? expiresAt : null;
}

/**
 * Secrets a delivery is signed with: the current one, plus the previous one while its rotation overlap is active.
 */
export function resolveActiveSigningSecrets(
  entity: Pick<WebhookEndpointEntity, 'signingSecret' | 'previousSigningSecret' | 'previousSigningSecretExpiresAt'>,
  now = Date.now(),
): string[] {
  const secrets = [entity.signingSecret];
  const expiresAt = entity.previousSigningSecretExpiresAt;

  if (entity.previousSigningSecret && expiresAt && new Date(expiresAt).getTime() > now) {
    secrets.push(entity.previousSigningSecret);
  }

  return secrets;
}
