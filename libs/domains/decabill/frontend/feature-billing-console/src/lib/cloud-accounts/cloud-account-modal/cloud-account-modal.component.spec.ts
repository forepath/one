import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import {
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
  type CustomerCloudAccountOptions,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { CloudAccountModalComponent } from './cloud-account-modal.component';

const options: CustomerCloudAccountOptions = {
  providers: [
    {
      id: 'hetzner',
      displayName: 'Hetzner Cloud',
      credentialFields: [{ envKey: 'HETZNER_API_TOKEN', label: 'API token', sensitive: true, type: 'string' }],
    },
  ],
  serviceTypes: [{ id: 'st-1', name: 'VM', description: null, providerIds: ['hetzner'] }],
};
const account = {
  id: 'acc-1',
  name: 'Project A',
  providerId: 'hetzner',
  providerName: 'Hetzner Cloud',
  serviceTypeIds: ['st-1'],
  credentialsConfigured: { HETZNER_API_TOKEN: true },
} as unknown as CustomerCloudAccount;

describe('CloudAccountModalComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: Record<string, jest.Mock>;

  function render(current: CustomerCloudAccount | null) {
    const fixture = TestBed.createComponent(CloudAccountModalComponent);

    fixture.componentRef.setInput('options', options);
    fixture.componentRef.setInput('account', current);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    service = { create: jest.fn(() => of(account)), update: jest.fn(() => of(account)) };
    notify = { success: jest.fn(), error: jest.fn() };
    TestBed.configureTestingModule({
      imports: [CloudAccountModalComponent],
      providers: [
        { provide: CustomerCloudAccountsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
  });

  it('creates an account with all credentials', () => {
    const fixture = render(null);
    const modal = fixture.componentInstance;

    expect(modal.form.providerId).toBe('hetzner');
    modal.form.name = 'Project A';
    modal.form.credentials['HETZNER_API_TOKEN'] = 'secret';
    modal.setServiceTypes(['st-1']);
    modal.submit();

    expect(service['create']).toHaveBeenCalledWith({
      name: 'Project A',
      providerId: 'hetzner',
      credentials: { HETZNER_API_TOKEN: 'secret' },
      serviceTypeIds: ['st-1'],
    });
    expect(modal.open()).toBe(false);
  });

  it('does not send credentials on edit unless new values were typed', () => {
    const fixture = render(account);
    const modal = fixture.componentInstance;

    expect(modal.credentialPlaceholder('HETZNER_API_TOKEN')).toBe('Configured. Leave blank to keep.');
    modal.form.name = 'Renamed';
    modal.touch();
    modal.submit();

    expect(service['update']).toHaveBeenCalledWith('acc-1', { name: 'Renamed' });
  });

  it('shows the server error inline', () => {
    service['create'].mockReturnValue(
      throwError(() => ({ error: { message: 'The provider rejected the credentials' } })),
    );

    const fixture = render(null);
    const modal = fixture.componentInstance;

    modal.form.name = 'A';
    modal.form.credentials['HETZNER_API_TOKEN'] = 'bad';
    modal.setServiceTypes(['st-1']);
    modal.submit();

    expect(modal.error()).toBe('The provider rejected the credentials');
    expect(modal.open()).toBe(true);
  });
});
