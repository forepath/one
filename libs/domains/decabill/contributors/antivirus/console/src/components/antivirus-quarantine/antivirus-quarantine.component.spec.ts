import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import { clickTestId, createAntivirusFacade, findByTestId, QUARANTINE_ENTRY } from '../../testing/antivirus.testing';
import type { AntivirusConfirmation } from '../../types/antivirus-tab.types';

import { AntivirusQuarantineComponent } from './antivirus-quarantine.component';

describe('AntivirusQuarantineComponent', () => {
  let facade: ReturnType<typeof createAntivirusFacade>;
  let fixture: ComponentFixture<AntivirusQuarantineComponent>;

  beforeEach(() => {
    facade = createAntivirusFacade();
    TestBed.configureTestingModule({
      imports: [AntivirusQuarantineComponent],
      providers: [{ provide: AntivirusFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(AntivirusQuarantineComponent);
    fixture.detectChanges();
  });

  it('says when nothing is in quarantine', () => {
    facade.quarantine$.next([]);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'antivirus-quarantine-empty')).not.toBeNull();
  });

  it('asks before a file is restored or deleted', () => {
    const asked: AntivirusConfirmation[] = [];

    fixture.componentInstance.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));
    facade.quarantine$.next([QUARANTINE_ENTRY]);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-quarantine-entry')?.textContent).toContain('2.0 KiB');
    clickTestId(fixture, 'antivirus-quarantine-restore');
    clickTestId(fixture, 'antivirus-quarantine-delete');
    expect(asked.map(({ title }) => title)).toEqual(['Restore', 'Delete file']);

    asked[0].run();
    expect(facade.run).toHaveBeenCalledWith(
      { kind: 'quarantine', entryId: 'q-1', action: 'restore' },
      'quarantine:q-1',
    );
  });

  it('cannot restore a file whose place is unknown', () => {
    facade.quarantine$.next([{ ...QUARANTINE_ENTRY, path: '' }]);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'antivirus-quarantine-restore')?.querySelector('button')?.disabled).toBe(true);
  });
});
