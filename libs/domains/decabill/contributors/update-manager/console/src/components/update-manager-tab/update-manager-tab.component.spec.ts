import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import {
  clickTestId,
  createUpdateManagerFacade,
  findByTestId,
  openManager,
  OVERVIEW,
  RUN,
} from '../../testing/update-manager.testing';

import { UpdateManagerTabComponent } from './update-manager-tab.component';

describe('UpdateManagerTabComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn() };
  let facade: ReturnType<typeof createUpdateManagerFacade>;
  let fixture: ComponentFixture<UpdateManagerTabComponent>;

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createUpdateManagerFacade();
    TestBed.configureTestingModule({
      imports: [UpdateManagerTabComponent],
      providers: [
        { provide: UpdateManagerFacade, useValue: facade },
        { provide: NOTIFY, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(UpdateManagerTabComponent);
    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();
  });

  it('opens the service once, and again when it changes', () => {
    fixture.componentRef.setInput('itemId', 'item-1 ');
    fixture.detectChanges();
    expect(facade.enter.mock.calls).toEqual([['sub-1', 'item-1', true]]);

    fixture.componentRef.setInput('adminMode', false);
    fixture.detectChanges();
    expect(facade.enter).toHaveBeenLastCalledWith('sub-1', 'item-1', false);
  });

  it('shows the list full width when nothing is open', () => {
    expect(findByTestId(fixture, 'update-manager-group-managers')).not.toBeNull();
    expect(findByTestId(fixture, 'update-manager-panels')).toBeNull();

    clickTestId(fixture, 'update-manager-row-manager');
    expect(facade.select).toHaveBeenCalledWith({ type: 'manager', id: 'apt' });
  });

  it('toasts a task that could not be started and shows run load errors inline', () => {
    facade.selectedRun$.next(RUN);
    facade.actionError$.next('Another task runs');
    facade.runDetailError$.next('Run not found');
    fixture.detectChanges();

    expect(notify.error).toHaveBeenCalledWith('Another task runs');
    expect(facade.dismissActionError).toHaveBeenCalled();
    expect(findByTestId(fixture, 'update-manager-run')).not.toBeNull();
    expect(findByTestId(fixture, 'update-manager-run-error')?.textContent).toContain('Run not found');
  });

  it('says what the server needs, and asks before it restarts', () => {
    openManager(facade, {
      ...OVERVIEW,
      reboot: { required: true, packages: ['linux-image-x'] },
      tooling: { installed: false, installing: false },
    });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'update-manager-reboot-required')?.textContent).toContain('linux-image-x');
    clickTestId(fixture, 'update-manager-install-tooling');
    expect(facade.startTask).toHaveBeenCalledWith('install-tooling', { kind: 'install-tooling' });

    const component = fixture.componentInstance as unknown as { closeConfirmation(isConfirmed: boolean): void };

    clickTestId(fixture, 'update-manager-reboot-now');
    component.closeConfirmation(false);
    expect(facade.reboot).not.toHaveBeenCalled();

    clickTestId(fixture, 'update-manager-reboot-now');
    component.closeConfirmation(true);
    expect(facade.reboot).toHaveBeenCalledTimes(1);
  });

  it('says when the server restarts instead of asking again', () => {
    openManager(facade, { ...OVERVIEW, reboot: { required: true, packages: [] } });
    facade.rebootScheduledAt$.next('2026-12-21T10:00:00.000Z');
    fixture.detectChanges();

    expect(findByTestId(fixture, 'update-manager-reboot-scheduled')?.textContent).toContain('2026');
    expect(findByTestId(fixture, 'update-manager-reboot-required')).toBeNull();
  });

  it('only names a package manager that it does not manage', () => {
    facade.selectedUnsupported$.next('zypper');
    fixture.detectChanges();

    expect(findByTestId(fixture, 'update-manager-unsupported')?.textContent).toContain('Zypper');
    expect(findByTestId(fixture, 'update-manager-manager')).toBeNull();
  });

  it('forgets the service when it closes', () => {
    fixture.destroy();
    expect(facade.clear).toHaveBeenCalledTimes(1);
  });
});
