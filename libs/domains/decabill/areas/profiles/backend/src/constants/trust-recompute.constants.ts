import { type EventData } from '../types/trust-recompute.types';
import { type FindTarget } from '../types/trust-recompute.types';

const textOf = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);
const accountOf =
  (read: (data: EventData) => unknown): FindTarget =>
  (data) => {
    const userId = textOf(read(data));

    return userId ? { kind: 'account', userId } : null;
  };
const supplierOf =
  (field: string): FindTarget =>
  (data) => {
    const profileId = textOf(data[field]);

    return profileId ? { kind: 'supplier', profileId } : null;
  };
const driverOf = (record: string): FindTarget =>
  accountOf((data) => (data[record] as EventData | null | undefined)?.['driverUserId']);
const forAll = (types: readonly string[], find: FindTarget): Record<string, FindTarget> =>
  Object.fromEntries(types.map((type) => [type, find]));

/** Names of events of other areas, because their types are not part of what those offer. */
export const TARGETS: Readonly<Record<string, FindTarget>> = {
  ...forAll(
    [
      'supplier_invoice.created',
      'supplier_invoice.updated',
      'supplier_invoice.issued',
      'supplier_invoice.voided',
      'supplier_invoice.deleted',
      'supplier_invoice.marked_paid',
      'supplier_invoice.marked_unpaid',
      'supplier_invoice.document_uploaded',
    ],
    supplierOf('supplierId'),
  ),
  'supplier_profile.updated': supplierOf('profileId'),
  // Locked, unlocked, or the second factor was reset.
  'user.updated': accountOf(({ id }) => id),
  ...forAll(
    ['vat_id.validation_succeeded', 'vat_id.validation_failed'],
    accountOf(({ userId }) => userId),
  ),
  ...forAll(
    ['time_entry.created', 'time_entry.updated', 'time_entry.deleted'],
    // Without an employee it is the time of who recorded it.
    accountOf(({ employeeUserId, recordedByUserId }) => employeeUserId ?? recordedByUserId),
  ),
  ...forAll(['vehicle.trip.created', 'vehicle.trip.updated', 'vehicle.trip.voided'], driverOf('trip')),
  ...forAll(['vehicle.accident.created', 'vehicle.accident.updated', 'vehicle.accident.deleted'], driverOf('accident')),
  ...forAll(
    ['vehicle.licence_check.created', 'vehicle.licence_check.deleted', 'vehicle.licence_check.overdue'],
    driverOf('licenceCheck'),
  ),
};

export const TRUST_RECOMPUTE_EVENTS: readonly string[] = Object.keys(TARGETS);
