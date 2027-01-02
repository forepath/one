import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import {
  clickTestId,
  createAntivirusFacade,
  findByTestId,
  FINISHED_SCAN,
  SCAN_ID,
} from '../../testing/antivirus.testing';

import { AntivirusTabComponent } from './antivirus-tab.component';

describe('AntivirusTabComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn() };
  let facade: ReturnType<typeof createAntivirusFacade>;
  let fixture: ComponentFixture<AntivirusTabComponent>;

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createAntivirusFacade();
    TestBed.configureTestingModule({
      imports: [AntivirusTabComponent],
      providers: [
        { provide: AntivirusFacade, useValue: facade },
        { provide: NOTIFY, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(AntivirusTabComponent);
    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.detectChanges();
  });

  it('opens the service once, and again when it changes', () => {
    fixture.componentRef.setInput('itemId', 'item-1 ');
    fixture.detectChanges();
    expect(facade.enter.mock.calls).toEqual([['sub-1', 'item-1', false]]);

    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();
    expect(facade.enter).toHaveBeenLastCalledWith('sub-1', 'item-1', true);
  });

  it('toasts results and failures once, and shows load errors of a section in place', () => {
    facade.selection$.next({ type: 'quarantine' });
    facade.notice$.next('Settings saved.');
    facade.actionError$.next('Restart failed');
    facade.sectionError$.next('Quarantine could not be loaded');
    fixture.detectChanges();

    expect(notify.success).toHaveBeenCalledWith('Settings saved.');
    expect(notify.error).toHaveBeenCalledWith('Restart failed');
    expect(facade.clearNotice).toHaveBeenCalledTimes(2);
    expect(findByTestId(fixture, 'antivirus-section-error')?.textContent).toContain('Quarantine could not be loaded');
  });

  it.each([
    [{ type: 'status' } as const, 'antivirus-status'],
    [{ type: 'quarantine' } as const, 'antivirus-quarantine'],
    [{ type: 'schedule' } as const, 'antivirus-schedule'],
    [{ type: 'scan', id: SCAN_ID } as const, 'antivirus-scan'],
  ])('shows the section %j', (selection, testId) => {
    facade.scan$.next(FINISHED_SCAN);
    facade.selection$.next(selection);
    fixture.detectChanges();

    expect(findByTestId(fixture, testId)).not.toBeNull();
  });

  it('opens a section from the list', () => {
    clickTestId(fixture, 'antivirus-row-status');
    expect(facade.select).toHaveBeenCalledWith({ type: 'status' });
  });

  it('runs an action only after it was confirmed', () => {
    const run = jest.fn();
    const component = fixture.componentInstance as unknown as {
      ask(confirmation: unknown): void;
      closeConfirmation(isConfirmed: boolean): void;
    };

    component.ask({ title: 'Delete file', message: '', confirmLabel: 'Delete file', danger: true, run });
    component.closeConfirmation(false);
    expect(run).not.toHaveBeenCalled();

    component.ask({ title: 'Delete file', message: '', confirmLabel: 'Delete file', danger: true, run });
    component.closeConfirmation(true);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('forgets the service when it closes', () => {
    fixture.destroy();
    expect(facade.clear).toHaveBeenCalledTimes(1);
  });
});
