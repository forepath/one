import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { PAGE_TABS } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { PROFILE_DETAIL_HOST, type ProfileMutationEvent } from '../../constants/profile-detail-host.tokens';
import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';

import { EmployeeProfileDetailPageComponent } from './employee-profile-detail-page.component';

const trust = { profileId: 'p1', userId: 'u1', score: 120, level: 'green', baseScore: 100, factors: [], sources: [] };

describe('EmployeeProfileDetailPageComponent', () => {
  const notify = { success: jest.fn() };
  const list = jest.fn();
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let mutations: Subject<ProfileMutationEvent>;
  let host: { runProfileAction: jest.Mock; profileMutations: Subject<ProfileMutationEvent> };
  let router: { navigate: jest.Mock; navigateByUrl: jest.Mock };
  let service: Record<'getById' | 'getOverview' | 'getTrustScore' | 'recomputeTrustScore', jest.Mock>;

  function open(): EmployeeProfileDetailPageComponent {
    const page = TestBed.runInInjectionContext(() => new EmployeeProfileDetailPageComponent());

    TestBed.tick();

    return page;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    list.mockReturnValue([{ id: 'time', label: 'Other', position: 20 }]);
    params = new BehaviorSubject(convertToParamMap({ profileId: 'p1', tab: 'overview' }));
    mutations = new Subject();
    host = { runProfileAction: jest.fn(), profileMutations: mutations };
    router = { navigate: jest.fn().mockResolvedValue(true), navigateByUrl: jest.fn().mockResolvedValue(true) };
    service = {
      getById: jest.fn(() => of({ id: 'p1', userId: 'u9', employeeNumber: 'E-1' })),
      getOverview: jest.fn(() =>
        of({ profileId: 'p1', userId: 'u9', trust: { score: 60, level: 'red' }, counts: { monthlyHours: [] } }),
      ),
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
        { provide: AdminEmployeeProfilesService, useValue: service },
      ],
    });
  });

  it('loads the record, its figures and its trust score', () => {
    const page = open();

    expect(service.getById).toHaveBeenCalledWith('p1');
    expect(service.getOverview).toHaveBeenCalledWith('p1');
    expect(service.getTrustScore).toHaveBeenCalledWith('p1');
    expect(page.trustLevelLabel()).toBe('High risk');
  });

  it('shows the tabs of other areas between its own and switches through the address', () => {
    const page = open();

    expect(list).toHaveBeenCalledWith('employee-profile');
    expect(page.tabs.slice(0, 2).map(({ id }) => id)).toEqual(['overview', 'time']);

    page.onTabChange('time');
    expect(router.navigate).toHaveBeenCalledWith(['/administration/employee-profiles', 'p1', 'time']);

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
    expect(router.navigateByUrl).toHaveBeenCalledWith('/administration/employee-profiles');
  });

  it('computes the trust score again', () => {
    open().recomputeTrust();

    expect(service.recomputeTrustScore).toHaveBeenCalledWith('p1');
    expect(service.getOverview).toHaveBeenCalledTimes(2);
  });

  it('knows the account and says when hours were valued again', () => {
    expect(open().userId()).toBe('u9');

    mutations.next({ type: 'revalued', id: 'p1' });
    expect(notify.success).toHaveBeenCalledWith('The hours of the employee were valued again.');
  });
});
