import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { PAGE_TABS } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { PROFILE_DETAIL_HOST, type ProfileMutationEvent } from '../../constants/profile-detail-host.tokens';
import { AdminCustomerProfilesService } from '../../services/admin-customer-profiles.service';

import { CustomerProfileDetailPageComponent } from './customer-profile-detail-page.component';

const trust = { profileId: 'p1', userId: 'u1', score: 120, level: 'green', baseScore: 100, factors: [], sources: [] };

describe('CustomerProfileDetailPageComponent', () => {
  const notify = { success: jest.fn() };
  const list = jest.fn();
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let mutations: Subject<ProfileMutationEvent>;
  let host: { runProfileAction: jest.Mock; profileMutations: Subject<ProfileMutationEvent> };
  let router: { navigate: jest.Mock; navigateByUrl: jest.Mock };
  let service: Record<'getById' | 'getOverview' | 'getTrustScore' | 'recomputeTrustScore', jest.Mock>;

  function open(): CustomerProfileDetailPageComponent {
    const page = TestBed.runInInjectionContext(() => new CustomerProfileDetailPageComponent());

    TestBed.tick();

    return page;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    list.mockReturnValue([{ id: 'invoices', label: 'Other', position: 20 }]);
    params = new BehaviorSubject(convertToParamMap({ profileId: 'p1', tab: 'overview' }));
    mutations = new Subject();
    host = { runProfileAction: jest.fn(), profileMutations: mutations };
    router = { navigate: jest.fn().mockResolvedValue(true), navigateByUrl: jest.fn().mockResolvedValue(true) };
    service = {
      getById: jest.fn(() => of({ id: 'p1', userId: 'u1', customerNumber: 'C-1', company: 'ACME' })),
      getOverview: jest.fn(() => of({ profileId: 'p1', userId: 'u1', trust: { score: 120, level: 'green' } })),
      getTrustScore: jest.fn(() => of(trust)),
      recomputeTrustScore: jest.fn(() => of(trust)),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: params, snapshot: { paramMap: params.value } } },
        { provide: Router, useValue: router },
        { provide: PROFILE_DETAIL_HOST, useValue: host },
        { provide: PAGE_TABS, useValue: { list } },
        { provide: NotifyService, useValue: notify },
        { provide: AdminCustomerProfilesService, useValue: service },
      ],
    });
  });

  it('loads the record, its figures and its trust score', () => {
    const page = open();

    expect(service.getById).toHaveBeenCalledWith('p1');
    expect(service.getOverview).toHaveBeenCalledWith('p1');
    expect(service.getTrustScore).toHaveBeenCalledWith('p1');
    expect(page.trustLevelLabel()).toBe('High trust');
  });

  it('shows the tabs of other areas between its own and switches through the address', () => {
    const page = open();

    expect(list).toHaveBeenCalledWith('customer-profile');
    expect(page.tabs.slice(0, 2).map(({ id }) => id)).toEqual(['overview', 'invoices']);

    page.onTabChange('invoices');
    expect(router.navigate).toHaveBeenCalledWith(['/administration/customer-profiles', 'p1', 'invoices']);

    params.next(convertToParamMap({ profileId: 'p1', tab: 'bogus' }));
    expect(page.activeTab()).toBe('overview');
  });

  it('uses the dialogs of the list and leaves with a deleted record', () => {
    const page = open();

    page.run('edit');
    expect(host.runProfileAction).toHaveBeenCalledWith('edit', expect.objectContaining({ id: 'p1' }));

    mutations.next({ type: 'updated', id: 'p1' });
    expect(service.getById).toHaveBeenCalledTimes(2);

    mutations.next({ type: 'deleted', id: 'other' });
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    mutations.next({ type: 'deleted', id: 'p1' });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/administration/customer-profiles');
  });

  it('computes the trust score again', () => {
    open().recomputeTrust();

    expect(service.recomputeTrustScore).toHaveBeenCalledWith('p1');
    expect(service.getOverview).toHaveBeenCalledTimes(2);
  });

  it('tells other tabs about the account and loads the chart again after a change', () => {
    const page = open();
    const before = page.chartReload();

    expect(page.title()).toBe('ACME');
    expect(page.subject()).toEqual({ userId: 'u1', name: 'ACME' });
    expect(page.referencesReload()).toBe(0);

    mutations.next({ type: 'updated', id: 'p1' });
    expect(page.chartReload()).toBe(before + 1);
  });
});
