import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import {
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { CloudAccountDetailPageComponent, cloudAccountOverviewItems } from './cloud-account-detail-page.component';

const account = {
  id: 'acc-1',
  name: 'Project A',
  providerId: 'hetzner',
  providerName: 'Hetzner Cloud',
  status: 'invalid',
  lastVerifiedAt: null,
  lastVerificationError: 'credentials_rejected',
  isActive: true,
  serviceTypeIds: ['st-1'],
  serviceTypes: [{ id: 'st-1', name: 'VM' }],
  credentialsConfigured: {},
  activeServicesCount: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
} as unknown as CustomerCloudAccount;

describe('CloudAccountDetailPageComponent', () => {
  it('maps the overview without credentials', () => {
    const items = cloudAccountOverviewItems(account);

    expect(items.find((item) => item.key === 'lastError')?.value).toBe('The provider rejected the credentials.');
    expect(items.find((item) => item.key === 'serviceTypes')?.value).toBe('VM');
    expect(JSON.stringify(items)).not.toContain('HETZNER_API_TOKEN');
  });

  it('loads the account and its services', () => {
    const service = {
      get: jest.fn(() => of(account)),
      services: jest.fn(() =>
        of([
          {
            subscriptionId: 's1',
            subscriptionNumber: 'SUB-1',
            itemId: 'i1',
            planName: 'VM S',
            displayName: null,
            hostname: 'host-1',
            subscriptionStatus: 'active',
            provisioningStatus: 'active',
            leftInCustomerCloudAt: null,
          },
        ]),
      ),
      options: jest.fn(() => of({ providers: [], serviceTypes: [] })),
    };

    TestBed.configureTestingModule({
      imports: [CloudAccountDetailPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'acc-1' })) } },
        { provide: CustomerCloudAccountsService, useValue: service },
        { provide: NotifyService, useValue: { success: jest.fn(), error: jest.fn(), result: jest.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(CloudAccountDetailPageComponent);

    fixture.detectChanges();

    expect(service.get).toHaveBeenCalledWith('acc-1');
    expect(fixture.componentInstance.services()).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Project A');
    expect(fixture.nativeElement.querySelector('[data-testid="cloud-account-locked"]')).toBeNull();

    fixture.componentInstance.account.set({ ...account, isActive: false, lockedAt: '2026-12-29T00:00:00Z' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="cloud-account-locked"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="cloud-account-availability"]').textContent).toContain(
      'Locked',
    );

    fixture.componentInstance.onTabChange('services');
    fixture.detectChanges();

    expect(fixture.componentInstance.activeTab()).toBe('services');
    expect(fixture.componentInstance.serviceColumns[0].value?.(fixture.componentInstance.services()[0])).toBe('host-1');
  });
});
