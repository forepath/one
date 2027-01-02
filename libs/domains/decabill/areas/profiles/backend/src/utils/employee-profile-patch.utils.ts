import { normalizeOutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { EmployeeProfileFieldsDto } from '../dto/employee-profile.dto';
import type { EmployeeProfileEntity } from '../entities/employee-profile.entity';

/** Everything else in a request (number, account, tenant) is ignored. */
const EDITABLE_FIELDS = [
  'firstName',
  'lastName',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'state',
  'country',
  'email',
  'phone',
  'language',
] as const satisfies readonly (keyof EmployeeProfileFieldsDto)[];

type EditableField = (typeof EDITABLE_FIELDS)[number];
export type EmployeeProfilePatch = Partial<Pick<EmployeeProfileEntity, EditableField>>;

function normalizeField(field: EditableField, raw: unknown): string | null {
  const value = (typeof raw === 'string' && raw.trim()) || null;

  if (field === 'language') return normalizeOutputLanguage(value);

  return field === 'country' ? (value?.toUpperCase() ?? null) : value;
}

/** An empty text clears a field. */
export const toEmployeeProfilePatch = (dto: EmployeeProfileFieldsDto): EmployeeProfilePatch =>
  Object.fromEntries(
    EDITABLE_FIELDS.filter((field) => dto[field] !== undefined).map((field) => [
      field,
      normalizeField(field, dto[field]),
    ]),
  );

/** Names of the fields that get another value. */
export const listChangedFields = (patch: EmployeeProfilePatch, existing: EmployeeProfileEntity): string[] =>
  EDITABLE_FIELDS.filter((field) => field in patch && (patch[field] ?? null) !== (existing[field] ?? null));
