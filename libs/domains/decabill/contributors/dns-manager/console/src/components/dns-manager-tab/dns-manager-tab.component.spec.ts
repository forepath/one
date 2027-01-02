import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';

import { createNotify, findByTestId, provideDnsManagerTesting } from '../../testing/dns-manager.testing';
import { DnsRecordsTableComponent } from '../dns-records-table/dns-records-table.component';

import { DnsManagerTabComponent } from './dns-manager-tab.component';

const grant = (id: string, zoneId: string): object => ({
  id,
  scope: 'zone',
  access: 'write',
  writable: true,
  origin: 'admin',
  root: `${zoneId}.example`,
  createdAt: '2026-12-01T00:00:00.000Z',
  zone: { id: zoneId, name: `${zoneId}.example`, status: 'active', nameservers: [], providerName: 'Cloudflare' },
});
const overview = (grants: object[]): object => ({
  grants,
  offers: [],
  limits: { recordQuota: 50, allowCustomerZones: false, defaultAccess: 'write' },
  capabilities: { recordTypes: ['A'], proxied: false },
});

describe('DnsManagerTabComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;
  let fixture: ComponentFixture<DnsManagerTabComponent>;
  let component: DnsManagerTabComponent;

  beforeEach(() => {
    service = {
      overview: jest.fn(() => of(overview([grant('g1', 'z1'), grant('g2', 'z2')]))),
      listRecords: jest.fn(() => of([])),
      updateGrantAccess: jest.fn(() => throwError(() => new Error('Access denied'))),
      removeGrant: jest.fn(() => of(undefined)),
    };
    notify = createNotify();
    TestBed.configureTestingModule({
      imports: [DnsManagerTabComponent],
      providers: provideDnsManagerTesting({ manager: service, notify }),
    });
    fixture = TestBed.createComponent(DnsManagerTabComponent);
    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();
    component = fixture.componentInstance;
  });

  it('loads the zones of the service and the records of the first one', () => {
    fixture.detectChanges();
    expect(service['overview']).toHaveBeenCalledWith('sub-1', 'item-1', true);
    expect(component.selectedGrantId()).toBe('g1');
    expect(service['listRecords'].mock.calls).toEqual([['sub-1', 'item-1', 'g1', true]]);
    expect(findByTestId(fixture, 'dns-grant-info')).not.toBeNull();
  });

  it('loads the records again when another zone is chosen or the zones are loaded again', () => {
    fixture.detectChanges();
    component.selectGrant('g2');
    fixture.detectChanges();
    expect(service['listRecords']).toHaveBeenLastCalledWith('sub-1', 'item-1', 'g2', true);

    component.load();
    fixture.detectChanges();
    expect(service['listRecords']).toHaveBeenCalledTimes(3);
    expect(component.selectedGrantId()).toBe('g2');
  });

  it('asks for records of another service only with its own zones', () => {
    fixture.detectChanges();
    service['overview'].mockReturnValue(of(overview([grant('g5', 'z5')])));
    fixture.componentRef.setInput('itemId', 'item-2');
    fixture.detectChanges();
    fixture.detectChanges();

    const table = fixture.debugElement.query(By.directive(DnsRecordsTableComponent));

    expect((table.componentInstance as DnsRecordsTableComponent).target()).toMatchObject({
      itemId: 'item-2',
      grantId: 'g5',
    });
    expect(service['listRecords']).not.toHaveBeenCalledWith('sub-1', 'item-2', 'g1', true);
  });

  it('toasts a failed access toggle (no dialog open)', () => {
    component.toggleAccess();

    expect(service['updateGrantAccess']).toHaveBeenCalledWith('sub-1', 'item-1', 'g1', 'read');
    expect(notify.error).toHaveBeenCalledWith('Access denied');
    expect(component.mutationError()).toBeNull();
  });

  it('keeps a failed removal inline in the open dialog and toasts a removed zone', () => {
    service['removeGrant'].mockReturnValueOnce(throwError(() => new Error('Still used')));
    component.openRemoveGrant();
    component.confirmRemoveGrant();
    expect(component.mutationError()).toBe('Still used');
    expect(notify.error).not.toHaveBeenCalled();

    component.confirmRemoveGrant();
    expect(component.removeGrantOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Zone removed from this service.');
  });

  it('selects the domain that was added', () => {
    component.showAdded({ domainId: 'z2' });
    expect(component.selectedGrantId()).toBe('g2');
    component.showAdded({ grantId: 'g1' });
    expect(component.selectedGrantId()).toBe('g1');
  });

  it('lets customers only remove zones that our team has not granted', () => {
    expect(component.canRemoveGrant({ origin: 'admin' } as never)).toBe(true);
    fixture.componentRef.setInput('adminMode', false);
    expect(component.canRemoveGrant({ origin: 'admin' } as never)).toBe(false);
    expect(component.canRemoveGrant({ origin: 'customer' } as never)).toBe(true);
    expect(component.canRemoveGrant(null)).toBe(false);
  });
});
