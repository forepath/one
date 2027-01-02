import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import {
  createNotify,
  DOMAIN_DETAIL,
  findByTestId,
  provideDnsManagerTesting,
  SERVICE,
} from '../../testing/dns-manager.testing';

import { DnsDomainServicesComponent } from './dns-domain-services.component';

describe('DnsDomainServicesComponent', () => {
  let domains: Record<string, jest.Mock>;
  let notify: ReturnType<typeof createNotify>;
  let refreshed: jest.Mock;

  function create(patch: object = {}) {
    const fixture = TestBed.createComponent(DnsDomainServicesComponent);

    fixture.componentRef.setInput('domain', { ...DOMAIN_DETAIL, services: [SERVICE], ...patch });
    fixture.componentInstance.refreshRequested.subscribe(refreshed);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    domains = { unassign: jest.fn(() => of(undefined)) };
    notify = createNotify();
    refreshed = jest.fn();
    TestBed.configureTestingModule({
      imports: [DnsDomainServicesComponent],
      providers: provideDnsManagerTesting({ domains, notify }),
    });
  });

  it('offers only what is possible', () => {
    const { rowMenu } = create().componentInstance;

    expect(rowMenu(SERVICE).map(({ id }) => id)).toEqual(['open', 'unassign']);
    expect(rowMenu({ ...SERVICE, itemId: null, removable: false })).toEqual([]);
    expect(findByTestId(create(), 'dns-domain-assign')).not.toBeNull();
    expect(findByTestId(create({ assignable: false }), 'dns-domain-assign')).toBeNull();
  });

  it('opens the DNS tab of a service in the area it is used in', () => {
    const fixture = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture.componentInstance.onRowAction(SERVICE, 'open');
    expect(navigate).toHaveBeenLastCalledWith(['/subscriptions', 's1', 'services', 'i1', 'dns-manager']);
    fixture.componentRef.setInput('adminMode', true);
    fixture.componentInstance.open(SERVICE);
    expect(navigate).toHaveBeenLastCalledWith(['/administration/subscriptions', 's1', 'services', 'i1', 'dns-manager']);
    fixture.componentInstance.open({ ...SERVICE, itemId: null });
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('takes the domain off a service and keeps the dialog open when that fails', () => {
    const list = create().componentInstance;

    domains['unassign'].mockReturnValueOnce(throwError(() => new Error('Still used')));
    list.onRowAction(SERVICE, 'unassign');
    expect(list.unassignMessage()).toContain('Remove shop.example from Server?');
    list.confirmUnassign();
    expect([list.unassignOpen(), refreshed.mock.calls.length]).toEqual([true, 0]);

    list.confirmUnassign();
    expect(domains['unassign']).toHaveBeenCalledWith('z1', 'g1', false);
    expect(notify.success).toHaveBeenCalledWith('Domain removed from the service.');
    expect([list.unassignOpen(), refreshed.mock.calls.length]).toEqual([false, 1]);
  });
});
