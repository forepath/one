import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';
import { deleteAdminEmployeeProfileSuccess } from '../admin-employee-profiles/admin-employee-profiles.actions';

import {
  loadEmployeeProfile,
  loadEmployeeProfileFailure,
  loadEmployeeProfileSuccess,
} from './employee-profile.actions';
import { loadEmployeeProfile$, reloadEmployeeProfileAfterAdminChange$ } from './employee-profile.effects';

describe('effects of the own employee profile', () => {
  let actions$: Observable<unknown>;
  let service: { getOwn: jest.Mock };

  beforeEach(() => {
    service = { getOwn: jest.fn() };
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: AdminEmployeeProfilesService, useValue: service }],
    });
  });

  it('loads the own profile (null when none exists)', (done) => {
    service.getOwn.mockReturnValue(of(null));
    actions$ = of(loadEmployeeProfile());

    TestBed.runInInjectionContext(() => {
      loadEmployeeProfile$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(loadEmployeeProfileSuccess({ profile: null }));
        done();
      });
    });
  });

  it('maps load errors', (done) => {
    service.getOwn.mockReturnValue(throwError(() => new Error('forbidden')));
    actions$ = of(loadEmployeeProfile());

    TestBed.runInInjectionContext(() => {
      loadEmployeeProfile$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(loadEmployeeProfileFailure({ error: 'forbidden' }));
        done();
      });
    });
  });

  it('reloads the own profile after a change on the Employees page', (done) => {
    actions$ = of(deleteAdminEmployeeProfileSuccess({ id: 'p1' }));

    TestBed.runInInjectionContext(() => {
      reloadEmployeeProfileAfterAdminChange$(actions$ as never).subscribe((action) => {
        expect(action).toEqual(loadEmployeeProfile());
        done();
      });
    });
  });
});
