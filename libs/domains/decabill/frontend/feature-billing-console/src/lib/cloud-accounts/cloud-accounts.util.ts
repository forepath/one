import type {
  CreateCustomerCloudAccountDto,
  CustomerCloudAccount,
  CustomerCloudAccountStatus,
  CustomerCloudProviderOption,
  CustomerCloudServiceTypeOption,
  UpdateCustomerCloudAccountDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import type { FpcBadgeTone, FpcCheckPickerItem } from '@forepath/shared/frontend/ui-components';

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

/** Create: name, every credential field and a service type. Edit: name, a service type, all or no credentials. */
export function cloudAccountFormValid(
  form: CloudAccountForm,
  fieldKeys: readonly string[],
  creating: boolean,
): boolean {
  const typed = Object.keys(typedCredentials(form, fieldKeys)).length;
  const credentialsOk = creating ? typed === fieldKeys.length && typed > 0 : typed === 0 || typed === fieldKeys.length;

  return !!form.name.trim() && !!form.providerId && form.serviceTypeIds.length > 0 && credentialsOk;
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
  const candidate = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = candidate?.error?.message ?? candidate?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || $localize`:@@featureCloudAccounts-genericError:The request failed. Please try again.`;
}

/** Customer service detail route of a service running in an account. */
export function cloudAccountServiceLink(subscriptionId: string, itemId: string): string[] {
  return ['/subscriptions', subscriptionId, 'services', itemId];
}
