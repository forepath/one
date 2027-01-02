import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { firstValueFrom } from 'rxjs';

import {
  clearAdminSupplierProfilesMutationError,
  createAdminSupplierProfile,
  deleteAdminSupplierProfile,
  loadAdminSupplierProfiles,
  saveAdminSupplierProfileCustomData,
  updateAdminSupplierProfile,
} from './admin-supplier-profiles.actions';
import { AdminSupplierProfilesFacade } from './admin-supplier-profiles.facade';
import { initialAdminSupplierProfilesState } from './admin-supplier-profiles.reducer';

describe('AdminSupplierProfilesFacade', () => {
  let facade: AdminSupplierProfilesFacade;
  let dispatch: jest.SpyInstance;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AdminSupplierProfilesFacade,
        provideMockStore({
          initialState: {
            adminSupplierProfiles: { ...initialAdminSupplierProfilesState, search: 'acme', pageSize: 25, total: 60 },
          },
        }),
      ],
    });
    facade = TestBed.inject(AdminSupplierProfilesFacade);
    dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');
  });

  it('loads the first page of a search, and keeps the search on other pages', () => {
    facade.loadProfiles({ search: 'acme' });
    facade.loadPage(3);
    facade.loadPage(1, 50);

    expect(dispatch.mock.calls).toEqual([
      [loadAdminSupplierProfiles({ search: 'acme', page: undefined, pageSize: undefined })],
      [loadAdminSupplierProfiles({ search: 'acme', page: 3, pageSize: 25 })],
      [loadAdminSupplierProfiles({ search: 'acme', page: 1, pageSize: 50 })],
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
      [createAdminSupplierProfile({ dto })],
      [updateAdminSupplierProfile({ id: 'p-1', dto, version: 'v1' })],
      [deleteAdminSupplierProfile({ id: 'p-1' })],
      [saveAdminSupplierProfileCustomData({ id: 'p-1', change })],
      [clearAdminSupplierProfilesMutationError()],
    ]);
  });

  it('reads the state', async () => {
    await expect(firstValueFrom(facade.total$)).resolves.toBe(60);
    await expect(firstValueFrom(facade.profiles$)).resolves.toEqual([]);
  });
});
