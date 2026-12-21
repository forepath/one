import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AdminEmployeeProfilesService,
  ProjectTimeEntriesService,
  type EmployeeTimeEntryItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

import { EmployeeTimeEntriesComponent, toDatetimeLocal } from './employee-time-entries.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../../billing-country-default').withOptionalCountry,
}));

const entry = (overrides: Partial<EmployeeTimeEntryItem> = {}): EmployeeTimeEntryItem => ({
  id: 't1',
  projectId: 'pr1',
  projectName: 'Website',
  ticketId: null,
  ticketTitle: null,
  description: 'Review',
  startedAt: '2026-12-01T09:00:00.000Z',
  endedAt: '2026-12-01T10:30:00.000Z',
  durationMinutes: 90,
  costRateNet: null,
  costCurrency: null,
  invoiceId: null,
  billedAt: null,
  ...overrides,
});

describe('EmployeeTimeEntriesComponent', () => {
  let timeEntries: Record<string, jest.Mock>;
  let component: EmployeeTimeEntriesComponent;

  beforeEach(() => {
    timeEntries = {
      create: jest.fn().mockReturnValue(of({})),
      update: jest.fn().mockReturnValue(of({})),
      delete: jest.fn().mockReturnValue(of(undefined)),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ProjectTimeEntriesService, useValue: timeEntries },
        {
          provide: AdminEmployeeProfilesService,
          useValue: { listTimeEntries: jest.fn().mockReturnValue(of({ items: [], total: 0 })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(EmployeeTimeEntriesComponent);

    fixture.componentRef.setInput('profileId', 'e1');
    fixture.componentRef.setInput('employeeUserId', 'u9');
    component = fixture.componentInstance;
  });

  it('offers edit and delete only for unbilled entries', () => {
    expect(component.rowMenu(entry()).map((item) => item.id)).toEqual(['edit', 'delete', 'copy-id']);
    expect(component.rowMenu(entry({ billedAt: '2026-12-02T00:00:00Z' })).map((item) => item.id)).toEqual(['copy-id']);
  });

  it('creates an entry for the chosen project with the employee fixed', () => {
    component.openCreate();
    expect(component.formValid()).toBe(false);

    component.form.projectId = 'pr2';
    component.form.description = '  Call  ';
    component.submit();

    expect(timeEntries['create']).toHaveBeenCalledWith(
      'pr2',
      expect.objectContaining({ employeeUserId: 'u9', description: 'Call', startedAt: expect.any(String) }),
    );
    expect(component.modalOpen()).toBe(false);
  });

  it('edits and deletes in the entry project', () => {
    component.onRowAction(entry(), 'edit');
    expect(component.form.startedAt).toBe(toDatetimeLocal(new Date('2026-12-01T09:00:00.000Z')));
    component.submit();
    expect(timeEntries['update']).toHaveBeenCalledWith('pr1', 't1', expect.objectContaining({ employeeUserId: 'u9' }));

    component.onRowAction(entry(), 'delete');
    component.confirmDelete();
    expect(timeEntries['delete']).toHaveBeenCalledWith('pr1', 't1');
  });

  it('keeps billed entries read-only and shows API errors', () => {
    component.onRowAction(entry({ billedAt: '2026-12-02T00:00:00Z' }), 'edit');
    expect(component.modalOpen()).toBe(false);

    timeEntries['create'].mockReturnValue(throwError(() => ({ error: { message: 'Project closed' } })));
    component.openCreate();
    component.form.projectId = 'pr2';
    component.submit();
    expect(component.error()).toBe('Project closed');
    expect(component.modalOpen()).toBe(true);
  });
});
