import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of } from 'rxjs';

import { BACKUPS_ADMIN_ROUTE_DATA_KEY } from '../../constants/backup-manager.constants';
import { provideBackupManagerTesting } from '../../testing/backup-manager.testing';

import { BackupsPageComponent } from './backups-page.component';

@Component({
  selector: 'decabill-test-customer-select',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('BackupsPageComponent', () => {
  const backups = {
    listBackups: jest.fn(() => of({ items: [], total: 0 })),
    listRestores: jest.fn(() => of({ items: [], total: 0 })),
  };

  function setup(data: object) {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [BackupsPageComponent],
      providers: [
        ...provideBackupManagerTesting({ backups }),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
      ],
    });

    const fixture = TestBed.createComponent(BackupsPageComponent);

    fixture.detectChanges();

    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('leads customers back to their dashboard', () => {
    expect(setup({}).element.querySelector('a[href="/dashboard?tab=modules"]')).not.toBeNull();
    expect(backups.listBackups).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('keeps the chosen customer for backups and restores', () => {
    const { fixture, element } = setup({ [BACKUPS_ADMIN_ROUTE_DATA_KEY]: true });

    expect(element.querySelector('a[href="/dashboard?tab=modules"]')).toBeNull();
    fixture.componentInstance.userId.set('user-1');
    fixture.componentInstance.view.set('restores');
    fixture.detectChanges();
    expect(backups.listRestores).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-1' }), true);
  });
});
