import type { CustomerReferenceValue } from '@decabill/profiles-api';

import type { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import type { ReferenceDetails } from '../types/reference-details.types';

/** The same for values that only differ in upper and lower case. */
export const referenceKey = ({ kind, value }: CustomerReferenceValue): string =>
  `${kind}\u0000${value.toLocaleLowerCase('en')}`;

/** Details that are not stored yet. Known ones never change on the way of a document. */
export function listMissingDetails(stored: CustomerReferenceEntity, details: ReferenceDetails): ReferenceDetails {
  return {
    ...(!stored.issuedOn && details.issuedOn ? { issuedOn: details.issuedOn } : {}),
    ...(!stored.validUntil && details.validUntil ? { validUntil: details.validUntil } : {}),
    ...(!stored.label && details.label ? { label: details.label } : {}),
    ...(!stored.notificationRoute?.email && details.notificationRoute
      ? { notificationRoute: details.notificationRoute }
      : {}),
  };
}

/** What changed, for the audit log. Without addresses: only whether there is a route. */
export const toAuditedChanges = (before: ReferenceDetails, after: ReferenceDetails): Record<string, unknown> => ({
  issuedOn: { from: before.issuedOn ?? null, to: after.issuedOn },
  validUntil: { from: before.validUntil ?? null, to: after.validUntil },
  label: { from: before.label ?? null, to: after.label },
  ...(after.notificationRoute !== undefined
    ? {
        notificationRoute: {
          from: Boolean(before.notificationRoute?.email),
          to: Boolean(after.notificationRoute?.email),
        },
      }
    : {}),
});
