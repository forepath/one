import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';

import {
  loadAdminEmployeeProfiles,
  loadAdminEmployeeProfilesFailure,
  loadAdminEmployeeProfilesSuccess,
} from './admin-employee-profiles.actions';
import { loadAdminEmployeeProfiles$ } from './admin-employee-profiles.effects';

describe('adminEmployeeProfiles effects', () => {
  let actions$: Observable<unknown>;
  let service: { list: jest.Mock };

  beforeEach(() => {
    service = { list: jest.fn() };

    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: AdminEmployeeProfilesService, useValue: service }],
    });
  });

  it('loads exactly the requested page with the total in one request (replace-page)', (done) => {
    service.list.mockReturnValue(of({ items: [{ id: 's-1' }], total: 26, limit: 25, offset: 25 }));
    actions$ = of(loadAdminEmployeeProfiles({ search: 'acme', page: 2 }));

    TestBed.runInInjectionContext(() => {
      loadAdminEmployeeProfiles$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminEmployeeProfilesSuccess({ profiles: [{ id: 's-1' }] as never, total: 26 }));
        expect(service.list).toHaveBeenCalledTimes(1);
        expect(service.list).toHaveBeenCalledWith({ limit: 25, offset: 25, search: 'acme' });
        done();
      });
    });
  });

  it('maps load errors', (done) => {
    service.list.mockReturnValue(throwError(() => new Error('load failed')));
    actions$ = of(loadAdminEmployeeProfiles({}));

    TestBed.runInInjectionContext(() => {
      loadAdminEmployeeProfiles$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminEmployeeProfilesFailure({ error: 'load failed' }));
        done();
      });
    });
  });
});
