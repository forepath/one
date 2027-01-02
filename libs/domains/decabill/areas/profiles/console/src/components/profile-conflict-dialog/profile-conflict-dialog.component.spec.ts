import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcConflictDialogComponent } from '@forepath/shared/frontend/ui-components';

import { ProfileConflictDialogComponent } from './profile-conflict-dialog.component';

interface City {
  city: string;
  phone: string;
}

describe('ProfileConflictDialogComponent', () => {
  let fixture: ComponentFixture<ProfileConflictDialogComponent<City, City>>;
  let resolved: City[];
  let mine: City;
  const dialog = () => fixture.debugElement.query(By.directive(FpcConflictDialogComponent));

  beforeEach(() => {
    mine = { city: 'Hamburg', phone: '1' };
    resolved = [];
    fixture = TestBed.createComponent<ProfileConflictDialogComponent<City, City>>(ProfileConflictDialogComponent);
    fixture.componentInstance.resolved.subscribe((values) => resolved.push(values));
    fixture.componentRef.setInput('toValues', ({ city, phone }: City) => ({ city, phone }));
    fixture.componentRef.setInput('readMine', () => mine);
    fixture.componentRef.setInput('stored', { city: 'Bonn', phone: '1' });
    fixture.detectChanges();
  });

  it('stays closed without a conflict', () => {
    expect(dialog().componentInstance.rows()).toBeNull();
  });

  it('puts my changes on top of those of others', () => {
    fixture.componentRef.setInput('current', { city: 'Berlin', phone: '2' });
    fixture.detectChanges();

    expect(dialog().componentInstance.rows()).toMatchObject([
      { field: 'city', mine: 'Hamburg', current: 'Berlin', isMine: true },
      { field: 'phone', mine: '1', current: '2', isMine: false },
    ]);

    dialog().triggerEventHandler('applied');
    expect(resolved).toEqual([{ city: 'Hamburg', phone: '2' }]);
  });

  it('can take what is saved instead', () => {
    fixture.componentRef.setInput('current', { city: 'Berlin', phone: '2' });
    fixture.detectChanges();
    dialog().triggerEventHandler('discarded');

    expect(resolved).toEqual([{ city: 'Berlin', phone: '2' }]);
  });
});
