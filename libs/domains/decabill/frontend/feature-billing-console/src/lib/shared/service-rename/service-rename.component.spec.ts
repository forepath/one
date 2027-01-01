import '@angular/localize/init';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ServiceDetailFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject } from 'rxjs';

import { canRenameService, renameServiceMenuItem, ServiceRenameComponent } from './service-rename.component';

describe('canRenameService', () => {
  it('allows services that are not running yet and refuses ended ones', () => {
    expect(canRenameService({ provisioningStatus: 'pending' }, 'active')).toBe(true);
    expect(canRenameService({ provisioningStatus: 'failed' }, 'active')).toBe(true);
    expect(canRenameService({ provisioningStatus: 'active', hasProviderReference: true }, 'pending_cancel')).toBe(true);
    expect(canRenameService({ provisioningStatus: 'active', hasProviderReference: false }, 'active')).toBe(false);
    expect(canRenameService({ provisioningStatus: 'active', hasProviderReference: true }, 'canceled')).toBe(false);
  });

  it('locks the action of suspended services with the reason', () => {
    expect(renameServiceMenuItem()).not.toHaveProperty('disabled');
    expect(renameServiceMenuItem('Suspended')).toMatchObject({ disabled: true, title: 'Suspended' });
  });
});

describe('ServiceRenameComponent', () => {
  let fixture: ComponentFixture<ServiceRenameComponent>;
  const renaming$ = new BehaviorSubject(false);
  const mutationError$ = new BehaviorSubject<string | null>(null);
  const facade = { renaming$, mutationError$, renameDisplayName: jest.fn() };
  const service = { subscriptionId: 'sub-1', itemId: 'item-1', displayName: 'Shop', defaultName: 'Starter' };
  // Protected members, as the template uses them.
  const view = () =>
    fixture.componentInstance as unknown as {
      modalOpen: () => boolean;
      draft: { (): string; set: (value: string) => void };
      error: () => string | null;
      save: () => void;
    };

  beforeEach(() => {
    jest.clearAllMocks();
    renaming$.next(false);
    mutationError$.next(null);
    TestBed.configureTestingModule({
      imports: [ServiceRenameComponent],
      providers: [{ provide: ServiceDetailFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(ServiceRenameComponent);
    fixture.detectChanges();
  });

  it('saves the trimmed alias and closes on success', () => {
    fixture.componentInstance.open(service, true);
    expect(view().draft()).toBe('Shop');
    view().draft.set('  Blog ');
    view().save();

    expect(facade.renameDisplayName).toHaveBeenCalledWith('sub-1', 'item-1', 'Blog', true);
    renaming$.next(true);
    renaming$.next(false);
    expect(view().modalOpen()).toBe(false);
  });

  it('clears the alias with an empty name', () => {
    fixture.componentInstance.open(service);
    view().draft.set(' ');
    view().save();

    expect(facade.renameDisplayName).toHaveBeenCalledWith('sub-1', 'item-1', null, false);
  });

  it('starts empty when the name is the default name and sends nothing without a change', () => {
    fixture.componentInstance.open({ ...service, displayName: 'Starter' });
    expect(view().draft()).toBe('');
    view().save();

    expect(facade.renameDisplayName).not.toHaveBeenCalled();
    expect(view().modalOpen()).toBe(false);
  });

  it('stays open with the message when saving fails', () => {
    fixture.componentInstance.open(service);
    view().draft.set('Blog');
    view().save();
    renaming$.next(true);
    mutationError$.next('Not allowed');
    renaming$.next(false);

    expect(view().modalOpen()).toBe(true);
    expect(view().error()).toBe('Not allowed');
  });
});
