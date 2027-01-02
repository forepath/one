import type {
  CreateCustomerDnsAccountDto,
  CustomerDnsAccount,
  UpdateCustomerDnsAccountDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_DELETE, DB_DL_EDIT, DB_DL_OPEN, dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import type { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import type { FpcMenuItem, FpcTableColumn } from '@forepath/shared/frontend/ui-components';

import {
  cloudAccountsErrorMessage,
  cloudAccountStatusLabel,
  cloudVerificationErrorLabel,
  customerAccountAvailabilityMenu,
} from './cloud-accounts.util';

/** Form of the create / edit modal. Credential values stay empty on edit until the customer types new ones. */
export interface DnsAccountForm {
  name: string;
  providerType: string;
  credentials: Record<string, string>;
}

export function emptyDnsAccountForm(providerType = ''): DnsAccountForm {
  return { name: '', providerType, credentials: {} };
}

function typedCredentials(form: DnsAccountForm, fieldKeys: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    fieldKeys.map((key) => [key, (form.credentials[key] ?? '').trim()]).filter(([, value]) => value !== ''),
  );
}

export function toCreateDnsAccountDto(form: DnsAccountForm, fieldKeys: readonly string[]): CreateCustomerDnsAccountDto {
  return {
    name: form.name.trim(),
    providerType: form.providerType,
    credentials: typedCredentials(form, fieldKeys),
  };
}

/** Only changed fields; credentials only when new values were typed (rotation). */
export function toUpdateDnsAccountDto(
  form: DnsAccountForm,
  original: Pick<CustomerDnsAccount, 'name'>,
  fieldKeys: readonly string[],
): UpdateCustomerDnsAccountDto {
  const credentials = typedCredentials(form, fieldKeys);
  const name = form.name.trim();

  return {
    ...(name !== original.name ? { name } : {}),
    ...(Object.keys(credentials).length > 0 ? { credentials } : {}),
  };
}

/** Create: name and every credential field. Edit: name, all or no credentials. */
export function dnsAccountFormValid(form: DnsAccountForm, fieldKeys: readonly string[], creating: boolean): boolean {
  const typed = Object.keys(typedCredentials(form, fieldKeys)).length;
  const credentialsOk = creating ? typed === fieldKeys.length && typed > 0 : typed === 0 || typed === fieldKeys.length;

  return !!form.name.trim() && !!form.providerType && credentialsOk;
}

/** Text of a verification error code; the server-related ones of cloud accounts are worded for domains. */
export function dnsVerificationErrorLabel(code: string | null | undefined): string | null {
  switch (code) {
    case 'credentials_read_only':
      return $localize`:@@featureDnsAccounts-errorReadOnly:The credentials are read-only; records cannot be changed with them.`;
    case 'project_mismatch':
      return $localize`:@@featureDnsAccounts-errorMismatch:The credentials cannot see all domains connected through this account.`;
    case 'provider_unsupported':
      return $localize`:@@featureDnsAccounts-errorUnsupported:This provider does not support own DNS accounts.`;
    default:
      return cloudVerificationErrorLabel(code);
  }
}

/** Localized text of a failed DNS account request (known codes), else the server's message. */
export function dnsAccountsErrorMessage(error: unknown): string {
  const body = (error as { error?: { code?: unknown; domain?: unknown; blockers?: { domains?: unknown } } } | null)
    ?.error;
  const code = typeof body?.code === 'string' ? body.code : '';

  if (code === 'project_mismatch' && typeof body?.domain === 'string') {
    return $localize`:@@featureDnsAccounts-errorDomainInvisible:The new credentials cannot see the domain ${body.domain}:domain:. Use credentials of the same account.`;
  }

  if (body?.blockers?.domains) {
    return $localize`:@@featureDnsAccounts-errorConnected:Domains are still connected through this account. Remove them on the Domains page first.`;
  }

  if (/^(credentials|provider|project)_/.test(code)) {
    return dnsVerificationErrorLabel(code) ?? cloudAccountsErrorMessage(error);
  }

  return cloudAccountsErrorMessage(error);
}

/** Row actions of a DNS account (customer list and admin profile tab share them; admins cannot edit or delete). */
export function dnsAccountRowMenu(account: CustomerDnsAccount, options: { manage: boolean }): FpcMenuItem[] {
  return [
    ...(options.manage
      ? [
          { id: 'open', label: DB_DL_OPEN, icon: 'box-arrow-up-right' },
          { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
        ]
      : []),
    { id: 'verify', label: $localize`:@@featureCloudAccounts-verify:Verify`, icon: 'shield-check' },
    ...customerAccountAvailabilityMenu(account, options),
    dbCopyIdItem(),
    ...(options.manage && !account.lockedAt
      ? [{ id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];
}

export function dnsAccountColumns(): FpcTableColumn<CustomerDnsAccount>[] {
  return [
    { id: 'name', label: $localize`:@@featureCloudAccounts-colName:Name`, value: (row) => row.name, required: true },
    {
      id: 'provider',
      label: $localize`:@@featureCloudAccounts-colProvider:Provider`,
      value: (row) => row.providerName,
    },
    {
      id: 'status',
      label: $localize`:@@featureCloudAccounts-colStatus:Status`,
      value: (row) => cloudAccountStatusLabel(row.status),
    },
    {
      id: 'domains',
      label: $localize`:@@featureDnsAccounts-colDomains:Domains`,
      value: (row) => row.domainCount,
      align: 'end',
      priority: 1,
    },
  ];
}

/** Toast of a verification result. */
export function notifyDnsAccountVerified(notify: NotifyService, account: CustomerDnsAccount): void {
  const status = cloudAccountStatusLabel(account.status);

  notify.result({
    tone: account.status === 'valid' ? 'success' : account.status === 'invalid' ? 'danger' : 'warning',
    message: $localize`:@@featureDnsAccounts-verified:DNS account checked: ${status}:status:.`,
  });
}

export function notifyDnsAccountLocked(notify: NotifyService, locked: boolean): void {
  notify.success(
    locked
      ? $localize`:@@featureDnsAccounts-lockedToast:DNS account locked.`
      : $localize`:@@featureDnsAccounts-unlockedToast:DNS account unlocked.`,
  );
}

export function notifyDnsAccountActive(notify: NotifyService, active: boolean): void {
  notify.success(
    active
      ? $localize`:@@featureDnsAccounts-activated:DNS account activated.`
      : $localize`:@@featureDnsAccounts-deactivated:DNS account deactivated.`,
  );
}
