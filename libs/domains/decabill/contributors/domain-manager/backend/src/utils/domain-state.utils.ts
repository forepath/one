import { type RegistrarDomain, RegistrarError } from '@forepath/decabill/backend/util-contributor-host';

import type { DomainEntity } from '../entities/domain.entity';
import type { DomainRegistrarAccess } from '../types/domain-services.types';

/** The registrar (or the setting of the account there) renews without an order. */
export function renewsItself(access: DomainRegistrarAccess, remote: RegistrarDomain): boolean {
  return !access.api.renew || remote.renewal === 'automatic';
}

/** What the registrar reports; fields it does not report keep their value. */
export function stateOf(domain: DomainEntity, remote: RegistrarDomain): Partial<DomainEntity> {
  return {
    expiresAt: remote.expiresAt ?? domain.expiresAt,
    ...(remote.nameservers && remote.nameservers.length > 0 ? { nameservers: remote.nameservers } : {}),
    autoRenew: remote.autoRenew ?? domain.autoRenew,
    transferLock: remote.locked ?? domain.transferLock,
    privacy: remote.privacy ?? domain.privacy,
    dsRecords: remote.dsRecords ?? domain.dsRecords,
    ownerVerificationPending: remote.ownerVerificationPending ?? domain.ownerVerificationPending,
  };
}

export function required<T>(method: T | undefined): T {
  if (!method) throw new RegistrarError('Not supported by the registrar', 'refused', 'not_supported');

  return method;
}
