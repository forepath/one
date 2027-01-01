import type {
  CreateCustomerCloudAccountDto,
  CustomerCloudAccount,
  CustomerCloudAccountOptions,
  CustomerCloudAccountStatus,
  CustomerCloudProviderOption,
  CustomerCloudServiceTypeOption,
  ServiceKind,
  UpdateCustomerCloudAccountDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone, FpcCheckPickerItem, FpcMenuItem } from '@forepath/shared/frontend/ui-components';

/** Form of the create / edit modal. Credential values stay empty on edit until the customer types new ones. */
export interface CloudAccountForm {
  name: string;
  providerId: string;
  credentials: Record<string, string>;
  serviceTypeIds: string[];
}

export function emptyCloudAccountForm(providerId = ''): CloudAccountForm {
  return { name: '', providerId, credentials: {}, serviceTypeIds: [] };
}

/** Edit form of an account: credentials are write-only and start empty ("leave blank to keep"). */
export function cloudAccountFormOf(account: CustomerCloudAccount): CloudAccountForm {
  return {
    name: account.name,
    providerId: account.providerId,
    credentials: {},
    serviceTypeIds: [...account.serviceTypeIds],
  };
}

function typedCredentials(form: CloudAccountForm, fieldKeys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};

  for (const key of fieldKeys) {
    const value = (form.credentials[key] ?? '').trim();

    if (value) out[key] = value;
  }

  return out;
}

export function toCreateCloudAccountDto(
  form: CloudAccountForm,
  fieldKeys: readonly string[],
): CreateCustomerCloudAccountDto {
  return {
    name: form.name.trim(),
    providerId: form.providerId,
    credentials: typedCredentials(form, fieldKeys),
    serviceTypeIds: [...form.serviceTypeIds],
  };
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
}

/** Only changed fields; credentials only when new values were typed (rotation). */
export function toUpdateCloudAccountDto(
  form: CloudAccountForm,
  original: CustomerCloudAccount,
  fieldKeys: readonly string[],
): UpdateCustomerCloudAccountDto {
  const credentials = typedCredentials(form, fieldKeys);
  const name = form.name.trim();

  return {
    ...(name !== original.name ? { name } : {}),
    ...(!sameIds(form.serviceTypeIds, original.serviceTypeIds) ? { serviceTypeIds: [...form.serviceTypeIds] } : {}),
    ...(Object.keys(credentials).length > 0 ? { credentials } : {}),
  };
}

/** Create: name and every credential field. Edit: name, all or no credentials. Service types can follow later. */
export function cloudAccountFormValid(
  form: CloudAccountForm,
  fieldKeys: readonly string[],
  creating: boolean,
): boolean {
  const typed = Object.keys(typedCredentials(form, fieldKeys)).length;
  const credentialsOk = creating ? typed === fieldKeys.length && typed > 0 : typed === 0 || typed === fieldKeys.length;

  return !!form.name.trim() && !!form.providerId && credentialsOk;
}

/** Service types of the selected provider, as check-picker items. */
export function cloudServiceTypeItems(
  serviceTypes: readonly CustomerCloudServiceTypeOption[],
  providerId: string,
): FpcCheckPickerItem[] {
  return serviceTypes
    .filter((type) => !providerId || type.providerIds.includes(providerId))
    .map((type) => ({ id: type.id, label: type.name, ...(type.description ? { hint: type.description } : {}) }));
}

/** Providers and service types of one kind of accounts: server providers or registrars. */
export function cloudAccountOptionsOfKind(
  options: CustomerCloudAccountOptions | null,
  kind: ServiceKind,
): CustomerCloudAccountOptions | null {
  if (!options) return null;

  const providers = options.providers.filter((provider) => (provider.serviceKind ?? 'server') === kind);
  const ids = new Set(providers.map((provider) => provider.id));

  return {
    ...options,
    providers,
    serviceTypes: options.serviceTypes.filter((type) => type.providerIds.some((id) => ids.has(id))),
  };
}

export function cloudProviderOf(
  providers: readonly CustomerCloudProviderOption[],
  providerId: string,
): CustomerCloudProviderOption | undefined {
  return providers.find((provider) => provider.id === providerId);
}

export function cloudAccountStatusTone(status: CustomerCloudAccountStatus): FpcBadgeTone {
  return status === 'valid' ? 'success' : status === 'invalid' ? 'danger' : 'warning';
}

export function cloudAccountStatusLabel(status: CustomerCloudAccountStatus): string {
  switch (status) {
    case 'valid':
      return $localize`:@@featureCloudAccounts-statusValid:Verified`;
    case 'invalid':
      return $localize`:@@featureCloudAccounts-statusInvalid:Rejected`;
    default:
      return $localize`:@@featureCloudAccounts-statusUnverified:Not verified`;
  }
}

export type CustomerAccountAvailability = 'active' | 'inactive' | 'locked';

/** Availability of a cloud or DNS account: a lock of the staff wins over the customer's own deactivation. */
export function customerAccountAvailability(account: {
  isActive: boolean;
  lockedAt?: string | null;
}): CustomerAccountAvailability {
  return account.lockedAt ? 'locked' : account.isActive ? 'active' : 'inactive';
}

export function customerAccountAvailabilityLabel(account: { isActive: boolean; lockedAt?: string | null }): string {
  switch (customerAccountAvailability(account)) {
    case 'locked':
      return $localize`:@@featureCloudAccounts-locked:Locked`;
    case 'inactive':
      return $localize`:@@featureCloudAccounts-inactive:Inactive`;
    default:
      return $localize`:@@featureCloudAccounts-active:Active`;
  }
}

export function customerAccountAvailabilityTone(account: {
  isActive: boolean;
  lockedAt?: string | null;
}): FpcBadgeTone {
  return account.lockedAt ? 'danger' : 'neutral';
}

/**
 * Availability actions of a cloud or DNS account. Customers activate and deactivate, but cannot lift a lock; staff
 * lock and unlock, and may activate an account the customer deactivated.
 */
export function customerAccountAvailabilityMenu(
  account: { isActive: boolean; lockedAt?: string | null },
  options: { manage: boolean },
): FpcMenuItem[] {
  const activate = { id: 'activate', label: $localize`:@@featureCloudAccounts-activate:Activate`, icon: 'play-circle' };

  if (options.manage) {
    if (account.lockedAt) return [];

    return account.isActive
      ? [{ id: 'deactivate', label: $localize`:@@featureCloudAccounts-deactivate:Deactivate`, icon: 'pause-circle' }]
      : [activate];
  }

  if (account.lockedAt) {
    return [{ id: 'unlock', label: $localize`:@@featureCloudAccounts-unlock:Unlock`, icon: 'unlock' }];
  }

  return [
    ...(account.isActive ? [] : [activate]),
    { id: 'lock', label: $localize`:@@featureCloudAccounts-lock:Lock`, icon: 'lock' },
  ];
}

/** Human text of a verification error code (`CustomerCloudVerificationError`); unknown codes as given. */
export function cloudVerificationErrorLabel(code: string | null | undefined): string | null {
  switch (code) {
    case null:
    case undefined:
    case '':
      return null;
    case 'credentials_rejected':
      return $localize`:@@featureCloudAccounts-errorRejected:The provider rejected the credentials.`;
    case 'credentials_read_only':
      return $localize`:@@featureCloudAccounts-errorReadOnly:The credentials are read-only; servers cannot be created with them.`;
    case 'credentials_missing':
      return $localize`:@@featureCloudAccounts-errorMissing:The credentials are incomplete.`;
    case 'ip_not_allowed':
      return $localize`:@@featureCloudAccounts-errorIpNotAllowed:The provider only accepts requests from addresses allowed there. Allow our addresses and verify the account again.`;
    case 'provider_unreachable':
      return $localize`:@@featureCloudAccounts-errorUnreachable:The provider could not be reached.`;
    case 'project_mismatch':
      return $localize`:@@featureCloudAccounts-errorProjectMismatch:The credentials cannot see the servers running in this account.`;
    case 'provider_unsupported':
      return $localize`:@@featureCloudAccounts-errorUnsupported:This provider does not support cloud accounts.`;
    default:
      return code;
  }
}

/** Server error text of a failed request (body message, else the error message). */
export function cloudAccountsErrorMessage(error: unknown): string {
  const candidate = error as { error?: { code?: string; message?: string | string[] }; message?: string } | null;

  if (candidate?.error?.code === 'customer_account_locked') {
    return $localize`:@@featureCloudAccounts-errorLocked:This account is locked. Please contact support.`;
  }

  const message = candidate?.error?.message ?? candidate?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || $localize`:@@featureCloudAccounts-genericError:The request failed. Please try again.`;
}

/** Customer service detail route of a service running in an account. */
export function cloudAccountServiceLink(subscriptionId: string, itemId: string): string[] {
  return ['/subscriptions', subscriptionId, 'services', itemId];
}
