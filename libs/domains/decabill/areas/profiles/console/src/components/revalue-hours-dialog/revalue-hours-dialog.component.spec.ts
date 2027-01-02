import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { AdminEmployeeProfilesService } from '../../services/admin-employee-profiles.service';

import { RevalueHoursDialogComponent } from './revalue-hours-dialog.component';

describe('RevalueHoursDialogComponent', () => {
  const revalue = jest.fn();
  const notify = { success: jest.fn() };
  const revalued = jest.fn();
  let fixture: ComponentFixture<RevalueHoursDialogComponent>;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminEmployeeProfilesService, useValue: { revalue } },
        { provide: NotifyService, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(RevalueHoursDialogComponent);
    fixture.componentInstance.revalued.subscribe(revalued);
    fixture.componentRef.setInput('profileId', '1');
    fixture.componentRef.setInput('name', 'Ada');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('values the hours again and reports the counts', () => {
    revalue.mockReturnValue(of({ cleared: 2, valued: 7 }));
    fixture.componentInstance.from.set('2026-11-01');
    fixture.componentInstance.submit();

    expect(revalue).toHaveBeenCalledWith('1', { from: '2026-11-01' });
    expect(notify.success).toHaveBeenCalledWith('Hours of Ada revalued: 7 valued, 2 without a rate.');
    expect(fixture.componentInstance.open()).toBe(false);
    expect(fixture.componentInstance.isBusy()).toBe(false);
    expect(revalued).toHaveBeenCalledTimes(1);
  });

  it('stays open with the problem when it fails', () => {
    revalue.mockReturnValue(throwError(() => ({ status: 500 })));
    fixture.componentInstance.submit();

    expect(revalue).toHaveBeenCalledWith('1', {});
    expect(fixture.componentInstance.problem()).toBe('The hours could not be revalued.');
    expect(fixture.componentInstance.open()).toBe(true);
    expect(notify.success).not.toHaveBeenCalled();
  });
});
