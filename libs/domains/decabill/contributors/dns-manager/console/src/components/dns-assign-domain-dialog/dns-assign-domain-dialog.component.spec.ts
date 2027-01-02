import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { createNotify, findByTestId, provideDnsManagerTesting, SERVICE } from '../../testing/dns-manager.testing';

import { DnsAssignDomainDialogComponent } from './dns-assign-domain-dialog.component';

describe('DnsAssignDomainDialogComponent', () => {
  const notify = createNotify();
  let domains: Record<string, jest.Mock>;

  function openDialog(adminMode: boolean) {
    TestBed.configureTestingModule({
      imports: [DnsAssignDomainDialogComponent],
      providers: provideDnsManagerTesting({ domains, notify }),
    });
    const fixture = TestBed.createComponent(DnsAssignDomainDialogComponent);

    fixture.componentRef.setInput('domainId', 'z1');
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    domains = {
      assignableServices: jest.fn(() => of([{ ...SERVICE, itemId: 'i2' }])),
      assign: jest.fn(() => of({})),
    };
  });

  it('assigns the domain to the first service unless another one is chosen', () => {
    openDialog(false).componentInstance.submit();
    expect(domains['assignableServices']).toHaveBeenCalledWith('z1', false);
    expect(domains['assign']).toHaveBeenCalledWith('z1', { subscriptionId: 's1', itemId: 'i2' }, false);
  });

  it('lets admins choose what the customer may do', () => {
    const dialog = openDialog(true).componentInstance;

    dialog.access.set('read');
    dialog.submit();
    expect(domains['assign']).toHaveBeenCalledWith('z1', { subscriptionId: 's1', itemId: 'i2', access: 'read' }, true);
  });

  it('shows errors in the dialog, also those of the list', () => {
    domains['assign'].mockReturnValue(throwError(() => new Error('Not possible')));
    const dialog = openDialog(false).componentInstance;

    dialog.submit();
    expect(dialog.error()).toBe('Not possible');
    expect(notify.error).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    domains['assignableServices'].mockReturnValue(throwError(() => new Error('Not loaded')));
    expect(openDialog(false).componentInstance.error()).toBe('Not loaded');
  });

  it('says so when there is no service', () => {
    domains['assignableServices'].mockReturnValue(of([]));
    const fixture = openDialog(false);

    expect(findByTestId(fixture, 'dns-domain-assign-none')).not.toBeNull();
    fixture.componentInstance.submit();
    expect(domains['assign']).not.toHaveBeenCalled();
  });
});
