import { TestBed } from '@angular/core/testing';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { of } from 'rxjs';

import { ContextImportAdminService } from '../../services/context-import-admin.service';

import { runExternalImportConfig, runExternalImportConfigSuccess } from './context-import.actions';
import { runExternalImportConfig$ } from './context-import.effects';

describe('context-import effects', () => {
  let actions$: Actions;
  let adminService: jest.Mocked<ContextImportAdminService>;

  beforeEach(() => {
    adminService = {
      listConnections: jest.fn(),
      listConfigs: jest.fn(),
      runConfig: jest.fn(),
    } as unknown as jest.Mocked<ContextImportAdminService>;

    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: ContextImportAdminService, useValue: adminService }],
    });
    actions$ = TestBed.inject(Actions);
  });

  it('runExternalImportConfig$ emits only success (no load-all reload)', (done) => {
    const emitted: unknown[] = [];

    actions$ = of(runExternalImportConfig({ id: 'cfg-1' }));
    adminService.runConfig.mockReturnValue(of(undefined));

    runExternalImportConfig$(actions$, adminService).subscribe({
      next: (action) => emitted.push(action),
      complete: () => {
        expect(emitted).toEqual([runExternalImportConfigSuccess({ id: 'cfg-1' })]);
        expect(adminService.listConnections).not.toHaveBeenCalled();
        expect(adminService.listConfigs).not.toHaveBeenCalled();
        done();
      },
    });
  });
});
