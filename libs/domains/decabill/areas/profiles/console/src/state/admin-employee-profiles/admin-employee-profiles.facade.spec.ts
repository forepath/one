import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom } from 'rxjs';

import {
  clearAdminEmployeeProfilesMutationError,
  createAdminEmployeeProfile,
  deleteAdminEmployeeProfile,
  loadAdminEmployeeProfiles,
  saveAdminEmployeeProfileCustomData,
  updateAdminEmployeeProfile,
} from './admin-employee-profiles.actions';
import { AdminEmployeeProfilesFacade } from './admin-employee-profiles.facade';
import { initialAdminEmployeeProfilesState } from './admin-employee-profiles.reducer';

describe('AdminEmployeeProfilesFacade', () => {
  let facade: AdminEmployeeProfilesFacade;
  let dispatch: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AdminEmployeeProfilesFacade,
        provideMockStore({
          initialState: {
            adminEmployeeProfiles: { ...initialAdminEmployeeProfilesState, search: 'acme', pageSize: 25, total: 60 },
          },
        }),
      ],
    });
    facade = TestBed.inject(AdminEmployeeProfilesFacade);
    dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');
  });

  it('loads the first page of a search, and keeps the search on other pages', () => {
    facade.loadProfiles({ search: 'acme' });
    facade.loadPage(3);
    facade.loadPage(1, 50);

    expect(dispatch.mock.calls).toEqual([
      [loadAdminEmployeeProfiles({ search: 'acme', page: undefined, pageSize: undefined })],
      [loadAdminEmployeeProfiles({ search: 'acme', page: 3, pageSize: 25 })],
      [loadAdminEmployeeProfiles({ search: 'acme', page: 1, pageSize: 50 })],
    ]);
  });

  it('creates, changes and deletes', () => {
    const dto = { firstName: 'Ada' } as never;
    const change = { stored: { customData: { a: '1' }, customDataVersion: 'd1' }, next: { a: '2' } };

    facade.createProfile(dto);
    facade.updateProfile('p-1', dto, 'v1');
    facade.deleteProfile('p-1');
    facade.saveCustomData('p-1', change);
    facade.clearMutationError();

    expect(dispatch.mock.calls).toEqual([
      [createAdminEmployeeProfile({ dto })],
      [updateAdminEmployeeProfile({ id: 'p-1', dto, version: 'v1' })],
      [deleteAdminEmployeeProfile({ id: 'p-1' })],
      [saveAdminEmployeeProfileCustomData({ id: 'p-1', change })],
      [clearAdminEmployeeProfilesMutationError()],
    ]);
  });

  it('reads the state', async () => {
    await expect(firstValueFrom(facade.total$)).resolves.toBe(60);
    await expect(firstValueFrom(facade.profiles$)).resolves.toEqual([]);
  });
});
