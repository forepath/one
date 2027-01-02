import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import { clickTestId, createAntivirusFacade, findByTestId, OVERVIEW } from '../../testing/antivirus.testing';
import { AntivirusTabStore } from '../antivirus-tab/antivirus-tab.store';

import { AntivirusScheduleComponent } from './antivirus-schedule.component';

describe('AntivirusScheduleComponent', () => {
  let facade: ReturnType<typeof createAntivirusFacade>;
  let fixture: ComponentFixture<AntivirusScheduleComponent>;

  beforeEach(() => {
    facade = createAntivirusFacade();
    TestBed.configureTestingModule({
      imports: [AntivirusScheduleComponent],
      providers: [AntivirusTabStore, { provide: AntivirusFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(AntivirusScheduleComponent);
    fixture.detectChanges();
  });

  const saveButton = (): HTMLButtonElement | null | undefined =>
    findByTestId(fixture, 'antivirus-schedule-save')?.querySelector('button');

  it('only shows the fields that the frequency needs', () => {
    const form = TestBed.inject(AntivirusTabStore);

    expect(OVERVIEW.status.schedule.frequency).toBe('off');
    expect(findByTestId(fixture, 'antivirus-schedule-time')).toBeNull();

    form.scheduleFrequency.set('weekly');
    fixture.detectChanges();
    expect(findByTestId(fixture, 'antivirus-schedule-time')).not.toBeNull();
    expect(findByTestId(fixture, 'antivirus-schedule-weekday')).not.toBeNull();
  });

  it('saves the schedule with its folders', () => {
    const form = TestBed.inject(AntivirusTabStore);

    form.scheduleFrequency.set('daily');
    form.scheduleTarget.set('paths');
    form.schedulePaths.set('/srv\n/home');
    fixture.detectChanges();
    clickTestId(fixture, 'antivirus-schedule-save');

    expect(facade.run).toHaveBeenCalledWith(
      { kind: 'schedule', input: { frequency: 'daily', time: '03:00', weekday: 1, paths: ['/srv', '/home'] } },
      'schedule',
    );
  });

  it('explains wrong folders and does not save them', () => {
    const form = TestBed.inject(AntivirusTabStore);

    form.scheduleFrequency.set('daily');
    form.scheduleTarget.set('paths');
    form.schedulePaths.set('relative');
    fixture.detectChanges();

    expect(saveButton()?.disabled).toBe(true);
    expect(findByTestId(fixture, 'antivirus-schedule')?.textContent).toContain('Absolute paths only');

    form.schedulePaths.set('/srv');
    form.scheduleTime.set('25:00');
    fixture.detectChanges();
    expect(saveButton()?.disabled).toBe(true);
  });
});
