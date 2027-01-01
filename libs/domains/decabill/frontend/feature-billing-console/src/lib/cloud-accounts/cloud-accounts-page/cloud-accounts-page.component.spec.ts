import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { CloudAccountsPageComponent, cloudAccountRowMenu } from './cloud-accounts-page.component';

const account: CustomerCloudAccount = {
  id: 'acc-1',
  userId: 'user-1',
  name: 'Project A',
  providerId: 'hetzner',
  providerName: 'Hetzner Cloud',
  status: 'valid',
  lastVerifiedAt: null,
  lastVerificationError: null,
  isActive: true,
  serviceTypeIds: ['st-1'],
  serviceTypes: [{ id: 'st-1', name: 'VM' }],
  credentialsConfigured: { HETZNER_API_TOKEN: true },
  activeServicesCount: 2,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('CloudAccountsPageComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: Record<string, jest.Mock>;

  beforeEach(() => {
    service = {
      list: jest.fn(() => of({ items: [account], total: 1 })),
      options: jest.fn(() => of({ providers: [], serviceTypes: [] })),
      verify: jest.fn(() => of({ ...account, status: 'invalid' })),
      update: jest.fn(() => of(account)),
      delete: jest.fn(() => throwError(() => ({ error: { message: 'The cloud account still has running services' } }))),
    };
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    TestBed.configureTestingModule({
      imports: [CloudAccountsPageComponent],
      providers: [
        provideRouter([]),
        { provide: CustomerCloudAccountsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
  });

  it('loads and renders the accounts', () => {
    const fixture = TestBed.createComponent(CloudAccountsPageComponent);

    fixture.detectChanges();

    expect(service['list']).toHaveBeenCalledWith(expect.objectContaining({ offset: 0, search: undefined }));
    expect(fixture.componentInstance.accounts()).toEqual([account]);
    expect(fixture.componentInstance.total()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Project A');
    // Accounts exist: no shared infrastructure notice.
    expect(fixture.nativeElement.querySelector('[data-testid="cloud-accounts-shared-infrastructure-info"]')).toBeNull();
    expect(fixture.componentInstance.columns.find((c) => c.id === 'serviceTypes')?.value?.(account)).toBe('VM');
  });

  it('explains shared infrastructure only while the customer has no account', () => {
    service['list'].mockReturnValue(of({ items: [], total: 0 }));

    const fixture = TestBed.createComponent(CloudAccountsPageComponent);

    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="cloud-accounts-shared-infrastructure-info"]')?.textContent,
    ).toContain('shared platform infrastructure');
    expect(fixture.nativeElement.textContent).toContain('No cloud accounts yet.');

    // A search without matches is not "no account yet".
    fixture.componentInstance.paging.search.set('nothing');
    fixture.detectChanges();

    expect(fixture.componentInstance.noAccountsYet()).toBe(false);
  });

  it('pages on the server', () => {
    const fixture = TestBed.createComponent(CloudAccountsPageComponent);

    fixture.detectChanges();
    const pageSize = fixture.componentInstance.paging.pageSize();

    fixture.componentInstance.paging.page.set(2);
    fixture.detectChanges();

    expect(service['list']).toHaveBeenLastCalledWith({
      kind: 'server',
      search: undefined,
      limit: pageSize,
      offset: pageSize,
    });
  });

  it('toasts the verification result and reloads', () => {
    const fixture = TestBed.createComponent(CloudAccountsPageComponent);

    fixture.detectChanges();
    fixture.componentInstance.onRowAction(account, 'verify');

    expect(service['verify']).toHaveBeenCalledWith('acc-1');
    expect(notify['result']).toHaveBeenCalledWith({ tone: 'danger', message: 'Cloud account checked: Rejected.' });
    expect(service['list']).toHaveBeenCalledTimes(2);
  });

  it('deactivates and shows a failed delete as toast', () => {
    const fixture = TestBed.createComponent(CloudAccountsPageComponent);

    fixture.detectChanges();
    fixture.componentInstance.onRowAction(account, 'deactivate');

    expect(service['update']).toHaveBeenCalledWith('acc-1', { isActive: false });

    fixture.componentInstance.onRowAction(account, 'delete');
    fixture.componentInstance.confirmDelete();

    expect(notify['error']).toHaveBeenCalledWith('The cloud account still has running services');
  });

  it('opens the detail page on row activation', () => {
    const fixture = TestBed.createComponent(CloudAccountsPageComponent);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture.componentInstance.openDetail(account);

    expect(navigate).toHaveBeenCalledWith(['/cloud-accounts', 'acc-1']);
  });

  it('offers edit and delete to customers only', () => {
    const customer = cloudAccountRowMenu(account, { manage: true }).map((item) => item.id);
    const admin = cloudAccountRowMenu({ ...account, isActive: false }, { manage: false }).map((item) => item.id);

    expect(customer).toEqual(expect.arrayContaining(['edit', 'verify', 'deactivate', 'delete']));
    expect(admin).toEqual(['verify', 'activate', 'lock', 'copy-id']);
  });
});
