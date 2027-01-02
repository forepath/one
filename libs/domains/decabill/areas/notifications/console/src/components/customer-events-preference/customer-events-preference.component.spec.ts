import '@angular/localize/init';

import { TestBed } from '@angular/core/testing';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import { NotificationPreferencesFacade } from '../../state/notification-preferences/notification-preferences.facade';

import { CustomerEventsPreferenceComponent } from './customer-events-preference.component';

describe('CustomerEventsPreferenceComponent', () => {
  function setup(staff: boolean) {
    const canAccess$ = new BehaviorSubject(staff);
    const preferences$ = new BehaviorSubject<{ customerEvents: boolean } | null>(null);
    const saving$ = new BehaviorSubject(false);
    const saveError$ = new BehaviorSubject<string | null>(null);
    const facade = { preferences$, saving$, saveError$, load: jest.fn(), update: jest.fn(), clear: jest.fn() };
    const notify = { success: jest.fn(), error: jest.fn() };

    TestBed.configureTestingModule({
      imports: [CustomerEventsPreferenceComponent],
      providers: [
        { provide: NotificationPreferencesFacade, useValue: facade },
        { provide: AuthenticationFacade, useValue: { canAccessBillingAdministration$: canAccess$ } },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(CustomerEventsPreferenceComponent);

    fixture.detectChanges();

    return { fixture, facade, notify, preferences$, saving$, saveError$, canAccess$ };
  }

  const input = (fixture: { nativeElement: HTMLElement }) =>
    fixture.nativeElement.querySelector('input[type="checkbox"]') as HTMLInputElement | null;

  it('stays hidden for customers and clears the preferences', () => {
    const { fixture, facade } = setup(false);

    expect(facade.load).not.toHaveBeenCalled();
    expect(facade.clear).toHaveBeenCalled();
    expect(input(fixture)).toBeNull();
  });

  it('loads and switches the preference of staff and toasts the outcome', () => {
    const { fixture, facade, notify, preferences$, saving$, saveError$ } = setup(true);

    expect(facade.load).toHaveBeenCalled();
    expect(input(fixture)).toBeNull();

    preferences$.next({ customerEvents: true });
    fixture.detectChanges();
    expect(input(fixture)?.checked).toBe(true);

    input(fixture)?.click();
    expect(facade.update).toHaveBeenCalledWith({ customerEvents: false });

    saving$.next(true);
    saving$.next(false);
    expect(notify.success).toHaveBeenCalledWith('You will no longer receive live notifications about customer events.');

    saving$.next(true);
    saveError$.next('Forbidden');
    saving$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Forbidden');
  });
});
