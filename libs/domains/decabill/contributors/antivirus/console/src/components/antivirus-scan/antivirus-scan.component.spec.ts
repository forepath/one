import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import {
  clickTestId,
  createAntivirusFacade,
  findByTestId,
  FINISHED_SCAN,
  RUNNING_SCAN,
  SCAN_ID,
} from '../../testing/antivirus.testing';
import type { AntivirusConfirmation } from '../../types/antivirus-tab.types';

import { AntivirusScanComponent } from './antivirus-scan.component';

describe('AntivirusScanComponent', () => {
  let facade: ReturnType<typeof createAntivirusFacade>;
  let fixture: ComponentFixture<AntivirusScanComponent>;

  beforeEach(() => {
    facade = createAntivirusFacade();
    TestBed.configureTestingModule({
      imports: [AntivirusScanComponent],
      providers: [{ provide: AntivirusFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(AntivirusScanComponent);
    fixture.detectChanges();
  });

  const listen = (): AntivirusConfirmation[] => {
    const asked: AntivirusConfirmation[] = [];

    fixture.componentInstance.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));

    return asked;
  };

  it('shows the findings and what could not be read', () => {
    facade.scan$.next(FINISHED_SCAN);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-finding')?.textContent).toContain('/srv/x.php');
    expect(findByTestId(fixture, 'antivirus-rejected-records')?.textContent).toContain('2 scanner record(s)');
    expect(findByTestId(fixture, 'antivirus-scan')?.textContent).toContain('Not reported by the resident scanner');
    expect(findByTestId(fixture, 'antivirus-finding-delete')?.querySelector('button')?.className).toContain(
      'btn-outline-danger',
    );
  });

  it('asks before a found file is moved or deleted', () => {
    const asked = listen();

    facade.scan$.next(FINISHED_SCAN);
    fixture.detectChanges();
    clickTestId(fixture, 'antivirus-finding-quarantine');
    clickTestId(fixture, 'antivirus-finding-delete');

    expect(asked.map(({ danger }) => danger)).toEqual([false, true]);
    expect(asked[1].message).toBe('/srv/x.php is deleted from the server. This cannot be undone.');
    expect(facade.run).not.toHaveBeenCalled();

    asked[1].run();
    expect(facade.run).toHaveBeenCalledWith(
      { kind: 'finding', scanId: SCAN_ID, findingId: 'f-1', action: 'delete' },
      'finding:f-1',
    );
  });

  it('shows the output of a running scan and can stop it', () => {
    const asked = listen();

    facade.scan$.next({ ...RUNNING_SCAN, logTail: 'Scanning /srv' });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-scan-output')?.textContent).toBe('Scanning /srv');
    clickTestId(fixture, 'antivirus-cancel-scan');
    asked[0].run();
    expect(facade.run).toHaveBeenCalledWith({ kind: 'cancelScan', scanId: SCAN_ID }, `cancel:${SCAN_ID}`);
  });

  it('shows a placeholder while the scan loads', () => {
    facade.loadingScan$.next(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('fpc-empty-state')).not.toBeNull();
  });
});
