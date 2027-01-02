import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import {
  clickTestId,
  createAntivirusFacade,
  findByTestId,
  FINISHED_SCAN,
  OVERVIEW,
} from '../../testing/antivirus.testing';

import { AntivirusSidebarComponent } from './antivirus-sidebar.component';

describe('AntivirusSidebarComponent', () => {
  let facade: ReturnType<typeof createAntivirusFacade>;
  let fixture: ComponentFixture<AntivirusSidebarComponent>;

  beforeEach(() => {
    facade = createAntivirusFacade();
    TestBed.configureTestingModule({
      imports: [AntivirusSidebarComponent],
      providers: [{ provide: AntivirusFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(AntivirusSidebarComponent);
    fixture.detectChanges();
  });

  it('lists the sections and opens them', () => {
    const opened = jest.fn();

    fixture.componentInstance.opened.subscribe(opened);
    facade.overview$.next({ ...OVERVIEW, scans: [FINISHED_SCAN] });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-group-scans')).not.toBeNull();
    // Counters sit at the row end.
    expect(
      findByTestId(fixture, 'antivirus-row-quarantine')?.querySelector('[data-testid="fpc-list-item-count"]'),
    ).not.toBeNull();
    clickTestId(fixture, 'antivirus-row-scan');
    expect(opened).toHaveBeenCalledWith({ type: 'scan', id: FINISHED_SCAN.id });
  });

  it('offers the installation when ClamAV is missing', () => {
    facade.overview$.next({ ...OVERVIEW, status: { ...OVERVIEW.status, installed: false } });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'antivirus-not-installed')).not.toBeNull();
    expect(findByTestId(fixture, 'antivirus-new-scan')).toBeNull();
    clickTestId(fixture, 'antivirus-install');
    expect(facade.run).toHaveBeenCalledWith({ kind: 'install' }, 'install');
  });

  it('asks for a new scan unless one is running', () => {
    const requested = jest.fn();

    fixture.componentInstance.scanRequested.subscribe(requested);
    clickTestId(fixture, 'antivirus-new-scan');
    expect(requested).toHaveBeenCalledTimes(1);

    facade.scanRunning$.next(true);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'antivirus-new-scan')?.querySelector('button')?.disabled).toBe(true);
  });

  it('reloads the open quarantine together with the status', () => {
    clickTestId(fixture, 'antivirus-refresh');
    expect(facade.reloadQuarantine).not.toHaveBeenCalled();

    facade.selection$.next({ type: 'quarantine' });
    fixture.detectChanges();
    clickTestId(fixture, 'antivirus-refresh');
    expect(facade.reload).toHaveBeenCalledTimes(2);
    expect(facade.reloadQuarantine).toHaveBeenCalledTimes(1);
  });
});
