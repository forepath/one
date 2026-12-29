import '@angular/localize/init';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CustomerDnsAccountsService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of } from 'rxjs';

import { DnsAccountModalComponent } from '../dns-account-modal/dns-account-modal.component';

import { DnsAccountsPageComponent } from './dns-accounts-page.component';

describe('DnsAccountsPageComponent', () => {
  const field = { envKey: 'TOKEN', label: 'Token', sensitive: true, type: 'string', required: true };
  const service = { options: jest.fn(), list: jest.fn(), create: jest.fn() };

  function create(items: unknown[] = []) {
    service.options.mockReturnValue(
      of({ providers: [{ type: 'mock', displayName: 'Mock', credentialFields: [field] }] }),
    );
    service.list.mockReturnValue(of({ items, total: items.length }));
    TestBed.configureTestingModule({
      imports: [DnsAccountsPageComponent],
      providers: [
        provideRouter([]),
        { provide: CustomerDnsAccountsService, useValue: service },
        { provide: NotifyService, useValue: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(DnsAccountsPageComponent);

    fixture.detectChanges();

    return fixture;
  }

  it('adds an account without asking for a plan', () => {
    const fixture = create();
    const has = (id: string) => !!document.querySelector(`[data-testid="${id}"]`);

    document.body.appendChild(fixture.nativeElement);
    expect(has('dns-accounts-create')).toBe(true);
    fixture.componentInstance.openCreate();
    fixture.detectChanges();

    const modal = fixture.debugElement.query(By.directive(DnsAccountModalComponent))
      .componentInstance as DnsAccountModalComponent;

    service.create.mockReturnValue(of({ id: 'a1', status: 'valid' }));
    modal.form = { name: 'Main', providerType: 'mock', credentials: { TOKEN: 'x' } };
    expect(modal.valid()).toBe(true);
    modal.submit();
    expect(service.create).toHaveBeenCalledTimes(1);
    fixture.nativeElement.remove();
  });

  it('explains the DNS of the operator only while the customer has no account', () => {
    const fixture = create();
    const info = () => fixture.nativeElement.querySelector('[data-testid="dns-accounts-operator-dns-info"]');

    expect(info()).not.toBeNull();
    fixture.componentInstance.paging.search.set('nothing');
    fixture.detectChanges();
    expect(info()).toBeNull();
  });
});
