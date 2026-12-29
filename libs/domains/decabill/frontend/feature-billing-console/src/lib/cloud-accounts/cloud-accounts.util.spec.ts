import '@angular/localize/init';
import type { CustomerCloudAccount } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  cloudAccountFormOf,
  cloudAccountFormValid,
  cloudAccountsErrorMessage,
  cloudAccountStatusTone,
  cloudServiceTypeItems,
  cloudVerificationErrorLabel,
  customerAccountAvailabilityLabel,
  customerAccountAvailabilityMenu,
  emptyCloudAccountForm,
  toCreateCloudAccountDto,
  toUpdateCloudAccountDto,
} from './cloud-accounts.util';

const account = {
  id: 'acc-1',
  name: 'Project A',
  providerId: 'hetzner',
  serviceTypeIds: ['st-1'],
  credentialsConfigured: { HETZNER_API_TOKEN: true },
} as unknown as CustomerCloudAccount;
const keys = ['HETZNER_API_TOKEN'];

describe('cloud-accounts.util', () => {
  it('tells a lock of the staff from an own deactivation', () => {
    const locked = { isActive: false, lockedAt: '2026-12-29T00:00:00Z' };

    expect(customerAccountAvailabilityLabel({ isActive: true, lockedAt: null })).toBe('Active');
    expect(customerAccountAvailabilityLabel({ isActive: false, lockedAt: null })).toBe('Inactive');
    expect(customerAccountAvailabilityLabel(locked)).toBe('Locked');
    expect(customerAccountAvailabilityMenu(locked, { manage: true })).toEqual([]);
    expect(customerAccountAvailabilityMenu(locked, { manage: false }).map((item) => item.id)).toEqual(['unlock']);
    expect(cloudAccountsErrorMessage({ error: { code: 'customer_account_locked', message: 'raw' } })).toBe(
      'This account is locked. Please contact support.',
    );
  });

  it('builds the create payload with trimmed values', () => {
    const form = {
      ...emptyCloudAccountForm('hetzner'),
      name: ' Project A ',
      credentials: { HETZNER_API_TOKEN: ' secret ', OTHER: 'ignored' },
      serviceTypeIds: ['st-1'],
    };

    expect(toCreateCloudAccountDto(form, keys)).toEqual({
      name: 'Project A',
      providerId: 'hetzner',
      credentials: { HETZNER_API_TOKEN: 'secret' },
      serviceTypeIds: ['st-1'],
    });
  });

  it('omits untouched credentials and unchanged fields on edit', () => {
    const form = cloudAccountFormOf(account);

    expect(form.credentials).toEqual({});
    expect(toUpdateCloudAccountDto(form, account, keys)).toEqual({});
    expect(
      toUpdateCloudAccountDto(
        { ...form, name: 'Renamed', serviceTypeIds: ['st-1', 'st-2'], credentials: { HETZNER_API_TOKEN: 'new' } },
        account,
        keys,
      ),
    ).toEqual({ name: 'Renamed', serviceTypeIds: ['st-1', 'st-2'], credentials: { HETZNER_API_TOKEN: 'new' } });
  });

  it('requires every credential on create, all or none on edit', () => {
    const base = { ...emptyCloudAccountForm('hetzner'), name: 'A', serviceTypeIds: ['st-1'] };

    expect(cloudAccountFormValid(base, keys, true)).toBe(false);
    expect(cloudAccountFormValid({ ...base, credentials: { HETZNER_API_TOKEN: 't' } }, keys, true)).toBe(true);
    expect(cloudAccountFormValid(base, keys, false)).toBe(true);
    expect(cloudAccountFormValid({ ...base, serviceTypeIds: [] }, keys, false)).toBe(true);
    expect(cloudAccountFormValid({ ...base, name: ' ' }, keys, false)).toBe(false);
  });

  it('lists the service types of the selected provider', () => {
    const types = [
      { id: 'a', name: 'VM', description: null, providerIds: ['hetzner'] },
      { id: 'b', name: 'Droplet', description: 'DO', providerIds: ['digital-ocean'] },
    ];

    expect(cloudServiceTypeItems(types, 'hetzner')).toEqual([{ id: 'a', label: 'VM' }]);
    expect(cloudServiceTypeItems(types, 'digital-ocean')).toEqual([{ id: 'b', label: 'Droplet', hint: 'DO' }]);
  });

  it('maps verification error codes to texts', () => {
    expect(cloudVerificationErrorLabel(null)).toBeNull();
    expect(cloudVerificationErrorLabel('credentials_rejected')).toBe('The provider rejected the credentials.');
    expect(cloudVerificationErrorLabel('credentials_read_only')).toContain('read-only');
    expect(cloudVerificationErrorLabel('project_mismatch')).toContain('cannot see the servers');
    expect(cloudVerificationErrorLabel('provider_unreachable')).toBe('The provider could not be reached.');
    expect(cloudVerificationErrorLabel('something_new')).toBe('something_new');
  });

  it('maps status tones and server error messages', () => {
    expect(cloudAccountStatusTone('valid')).toBe('success');
    expect(cloudAccountStatusTone('invalid')).toBe('danger');
    expect(cloudAccountStatusTone('unverified')).toBe('warning');
    expect(cloudAccountsErrorMessage({ error: { message: 'Rejected' } })).toBe('Rejected');
    expect(cloudAccountsErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a, b');
  });
});
