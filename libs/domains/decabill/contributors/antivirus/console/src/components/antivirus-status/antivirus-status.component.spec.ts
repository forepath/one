import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import { clickTestId, createAntivirusFacade, findByTestId, OVERVIEW } from '../../testing/antivirus.testing';
import { AntivirusTabStore } from '../antivirus-tab/antivirus-tab.store';

import { AntivirusStatusComponent } from './antivirus-status.component';

describe('AntivirusStatusComponent', () => {
  let facade: ReturnType<typeof createAntivirusFacade>;
  let fixture: ComponentFixture<AntivirusStatusComponent>;

  beforeEach(() => {
    facade = createAntivirusFacade();
    TestBed.configureTestingModule({
      imports: [AntivirusStatusComponent],
      providers: [AntivirusTabStore, { provide: AntivirusFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(AntivirusStatusComponent);
    fixture.detectChanges();
  });

  it('shows the state, the databases and the settings', () => {
    expect(findByTestId(fixture, 'antivirus-status')?.textContent).toContain('Resident scanner (running)');
    expect(findByTestId(fixture, 'antivirus-databases')?.textContent).toContain('daily');
    expect(findByTestId(fixture, 'antivirus-settings')).not.toBeNull();
  });

  it('updates the signatures with an icon-only, muted action', () => {
    const button = findByTestId(fixture, 'antivirus-update-signatures')?.querySelector('button');

    expect(button?.textContent?.trim()).toBe('');
    expect(button?.getAttribute('aria-label')).toBe('Update signatures');
    expect(button?.className).toContain('btn-secondary');
    clickTestId(fixture, 'antivirus-update-signatures');
    expect(facade.run).toHaveBeenCalledWith({ kind: 'updateSignatures' }, 'signatures');
  });

  it('only sends settings that changed', () => {
    const form = TestBed.inject(AntivirusTabStore);

    clickTestId(fixture, 'antivirus-settings-save');
    expect(facade.run).not.toHaveBeenCalled();

    form.checksPerDay.set('12');
    fixture.detectChanges();
    clickTestId(fixture, 'antivirus-settings-save');
    expect(facade.run).toHaveBeenCalledWith({ kind: 'settings', input: { checksPerDay: 12 } }, 'settings');
  });

  it('does not save a wrong number of checks', () => {
    TestBed.inject(AntivirusTabStore).checksPerDay.set('99');
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-settings-save')?.querySelector('button')?.disabled).toBe(true);
    expect(findByTestId(fixture, 'antivirus-settings')?.textContent).toContain('from 1 to 50');
  });

  it('says when no signatures were loaded yet', () => {
    facade.overview$.next({ ...OVERVIEW, status: { ...OVERVIEW.status, databases: [], signaturesUpdatedAt: null } });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-databases')?.textContent).toContain('No signatures were downloaded yet');
    expect(findByTestId(fixture, 'antivirus-status')?.textContent).toContain('No signatures');
  });
});
