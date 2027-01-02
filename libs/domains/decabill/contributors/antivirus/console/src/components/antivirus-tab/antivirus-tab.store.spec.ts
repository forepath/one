import { TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import { createAntivirusFacade, OVERVIEW } from '../../testing/antivirus.testing';
import type { AntivirusStatus } from '../../types/antivirus.types';

import { AntivirusTabStore } from './antivirus-tab.store';

describe('AntivirusTabStore', () => {
  const facade = createAntivirusFacade();
  const show = (status: Partial<AntivirusStatus>): void => {
    facade.overview$.next({ ...OVERVIEW, status: { ...OVERVIEW.status, ...status } });
    TestBed.tick();
  };
  let store: AntivirusTabStore;

  beforeEach(() => {
    facade.overview$.next(null);
    facade.pendingKey$.next(null);
    TestBed.configureTestingModule({
      providers: [AntivirusTabStore, { provide: AntivirusFacade, useValue: facade }],
    });
    store = TestBed.inject(AntivirusTabStore);
  });

  it('starts with the values of the server', () => {
    show({
      schedule: { frequency: 'weekly', time: '04:30', weekday: 6, paths: ['/srv', '/home'], timerActive: true },
    });

    expect([store.scannerMode(), store.checksPerDay()]).toEqual(['daemon', '24']);
    expect([store.scheduleFrequency(), store.scheduleTime(), store.scheduleWeekday()]).toEqual([
      'weekly',
      '04:30',
      '6',
    ]);
    expect([store.scheduleTarget(), store.schedulePaths()]).toEqual(['paths', '/srv\n/home']);
  });

  it('suggests a scanner that fits the memory while none is chosen', () => {
    show({ scannerMode: null, daemonRecommended: false });
    expect(store.scannerMode()).toBe('on-demand');
  });

  it('keeps what the person types until the server sends a newer status', () => {
    show({});
    store.checksPerDay.set('12');
    show({});
    expect(store.checksPerDay()).toBe('12');

    show({ collectedAt: '2026-12-21T09:00:00.000Z' });
    expect(store.checksPerDay()).toBe('24');
  });

  it('does not overwrite a form that is being saved', () => {
    show({});
    store.checksPerDay.set('12');
    facade.pendingKey$.next('settings');
    show({ collectedAt: '2026-12-21T09:00:00.000Z' });

    expect(store.checksPerDay()).toBe('12');
  });
});
