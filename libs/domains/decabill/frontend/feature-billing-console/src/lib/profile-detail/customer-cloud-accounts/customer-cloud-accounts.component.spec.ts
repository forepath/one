import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CustomerCloudAccountsService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { CustomerCloudAccountsComponent } from './customer-cloud-accounts.component';

describe('CustomerCloudAccountsComponent (admin profile tab)', () => {
  it('lists the customer accounts and uses the admin endpoints', () => {
    const account = { id: 'acc-1', name: 'A', status: 'valid', isActive: true, serviceTypes: [] };
    const service = {
      listForCustomer: jest.fn(() => of({ items: [account], total: 1 })),
      adminVerify: jest.fn(() => of(account)),
      adminSetActive: jest.fn(() => of(account)),
    };
    const notify = { success: jest.fn(), error: jest.fn(), result: jest.fn() };

    TestBed.configureTestingModule({
      imports: [CustomerCloudAccountsComponent],
      providers: [
        provideRouter([]),
        { provide: CustomerCloudAccountsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(CustomerCloudAccountsComponent);

    fixture.componentRef.setInput('userId', 'user-1');
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.load({ limit: 25, offset: 0 }).subscribe();
    expect(service.listForCustomer).toHaveBeenCalledWith('user-1', { limit: 25, offset: 0 });
    expect(component.rowMenu(account as never).map((item) => item.id)).not.toContain('delete');

    component.onRowAction(account as never, 'lock');
    expect(service.adminSetActive).toHaveBeenLastCalledWith('acc-1', false);
    expect(notify.success).toHaveBeenLastCalledWith('Cloud account locked.');
    component.onRowAction(account as never, 'unlock');
    expect(service.adminSetActive).toHaveBeenLastCalledWith('acc-1', true);
    expect(notify.success).toHaveBeenLastCalledWith('Cloud account unlocked.');

    component.onRowAction(account as never, 'verify');
    expect(service.adminVerify).toHaveBeenCalledWith('acc-1');
    expect(notify.result).toHaveBeenCalled();
  });
});
