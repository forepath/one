import { BadRequestException } from '@nestjs/common';

import { DOMAIN_ACTIONS, DOMAIN_CONFIG } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import type { DomainAction } from '../types/domain-manager.types';
import type { DomainTldOffer } from '../types/domain-services.types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The customer continues a domain that still runs although its contract ended. */
export function isContinuation(
  domain: DomainEntity,
  order: { userId: string; provider: string; customerCloudAccountId: string | null },
): boolean {
  return (
    domain.contractEndedAt !== null &&
    domain.userId === order.userId &&
    domain.providerId === order.provider &&
    domain.customerCloudAccountId === order.customerCloudAccountId
  );
}

export function supportsAction(offer: DomainTldOffer, action: DomainAction): boolean {
  return action === 'connect' || (action === 'register' ? offer.capabilities.register : offer.capabilities.transferIn);
}

export function textOf(config: Record<string, unknown>, key: string): string {
  const value = config[key];

  return typeof value === 'string' ? value.trim() : '';
}

export function actionOf(config: Record<string, unknown>): DomainAction {
  const value = textOf(config, DOMAIN_CONFIG.action);

  return DOMAIN_ACTIONS.find((action) => action === value) ?? 'register';
}

export function contactIdOf(config: Record<string, unknown>, key: string): string | null {
  const value = textOf(config, key);

  if (value && !UUID_PATTERN.test(value)) throw new BadRequestException(`${key} must be a UUID`);

  return value || null;
}

export function isTrue(value: unknown): boolean {
  return value === true || value === 'true';
}
