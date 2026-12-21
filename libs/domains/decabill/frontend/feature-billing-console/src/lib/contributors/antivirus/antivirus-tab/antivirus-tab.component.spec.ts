import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject } from 'rxjs';

import type { AntivirusOverview, AntivirusSelection } from '../antivirus.types';
import { AntivirusFacade } from '../state/antivirus.facade';
import { OVERVIEW, RUNNING_SCAN, SCAN_ID } from '../state/antivirus.test-fixtures';

import { AntivirusTabComponent } from './antivirus-tab.component';

describe('AntivirusTabComponent', () => {
  const overview$ = new BehaviorSubject<AntivirusOverview | null>(null);
  const selection$ = new BehaviorSubject<AntivirusSelection | null>(null);
  const scan$ = new BehaviorSubject(null as unknown);
  const quarantine$ = new BehaviorSubject(null as unknown);
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
  const facade = {
    overview$,
    selection$,
    scan$,
    quarantine$,
    loadingOverview$: new BehaviorSubject(false),
    loadingScan$: new BehaviorSubject(false),
    loadingQuarantine$: new BehaviorSubject(false),
    pendingKey$: new BehaviorSubject<string | null>(null),
    actionError$: new BehaviorSubject<string | null>(null),
    notice$: new BehaviorSubject<string | null>(null),
    sectionError$: new BehaviorSubject<string | null>(null),
    error$: new BehaviorSubject<string | null>(null),
    setupRunning$: new BehaviorSubject(false),
    scanRunning$: new BehaviorSubject(false),
    enter: jest.fn(),
    select: jest.fn(),
    run: jest.fn(),
    reload: jest.fn(),
    reloadQuarantine: jest.fn(),
    clearNotice: jest.fn(),
    clear: jest.fn(),
  };

  function render() {
    TestBed.configureTestingModule({
      imports: [AntivirusTabComponent],
      providers: [
        { provide: AntivirusFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(AntivirusTabComponent);

    fixture.componentInstance.subscriptionId = 'sub-1';
    fixture.componentInstance.itemId = 'item-1';
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    return fixture;
  }

  const query = (fixture: ReturnType<typeof render>, testId: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  beforeEach(() => {
    jest.clearAllMocks();
    overview$.next(null);
    selection$.next(null);
    scan$.next(null);
    quarantine$.next(null);
    facade.actionError$.next(null);
    facade.notice$.next(null);
    facade.sectionError$.next(null);
  });

  it('toasts action results and failures once, and shows section load errors inline', () => {
    overview$.next(OVERVIEW);
    selection$.next({ type: 'quarantine' });

    const fixture = render();

    facade.notice$.next('Settings saved.');
    facade.actionError$.next('Restart failed');
    facade.sectionError$.next('Quarantine could not be loaded');
    fixture.detectChanges();

    expect(notify.success).toHaveBeenCalledWith('Settings saved.');
    expect(notify.error).toHaveBeenCalledWith('Restart failed');
    expect(facade.clearNotice).toHaveBeenCalledTimes(2);
    expect(query(fixture, 'antivirus-section-error')?.textContent).toContain('Quarantine could not be loaded');
  });

  it('offers the install when ClamAV is missing', () => {
    overview$.next({ ...OVERVIEW, status: { ...OVERVIEW.status, installed: false } });

    const fixture = render();

    expect(facade.enter).toHaveBeenCalledWith('sub-1', 'item-1', false);
    expect(query(fixture, 'antivirus-not-installed')).not.toBeNull();
    (query(fixture, 'antivirus-install') as HTMLElement).querySelector('button')?.click();
    expect(facade.run).toHaveBeenCalledWith({ kind: 'install' }, 'install');
  });

  it('renders the status, settings and the sidebar groups', () => {
    overview$.next({ ...OVERVIEW, scans: [{ ...RUNNING_SCAN }] });
    selection$.next({ type: 'status' });

    const fixture = render();

    expect(query(fixture, 'antivirus-status')).not.toBeNull();
    expect(query(fixture, 'antivirus-databases')).not.toBeNull();
    expect(query(fixture, 'antivirus-settings')).not.toBeNull();
    expect(query(fixture, 'antivirus-group-scans')).not.toBeNull();
    expect(query(fixture, 'antivirus-row-scan')).not.toBeNull();
    expect(query(fixture, 'antivirus-row-schedule')).not.toBeNull();
    // ClamAV cannot be removed while the add-on is active (only when the add-on leaves the service).
    expect(query(fixture, 'antivirus-uninstall')).toBeNull();
    // Counters: the light metadata chip at the row end (no single-colour fill).
    expect(query(fixture, 'antivirus-row-quarantine-count')?.className).toContain('fpc-badge--info');
    // Content actions: muted, icon-only (the label is title / aria only).
    const update = query(fixture, 'antivirus-update-signatures');

    expect(update?.textContent?.trim()).toBe('');
    expect(update?.querySelector('button')?.getAttribute('aria-label')).toBe('Update signatures');
    expect(update?.querySelector('button')?.className).toContain('btn-dark');
  });

  it('renders a scan with findings, the quarantine and the schedule', () => {
    overview$.next(OVERVIEW);
    selection$.next({ type: 'scan', id: SCAN_ID });
    scan$.next({
      ...RUNNING_SCAN,
      status: 'completed',
      infectedFiles: 1,
      scannedFiles: null,
      rejectedRecords: 2,
      findings: [
        {
          id: 'f-1',
          path: '/srv/x.php',
          signature: 'Php.Webshell-1',
          state: 'detected',
          quarantineId: null,
          handledAt: null,
        },
      ],
    });

    const fixture = render();

    expect(query(fixture, 'antivirus-scan')).not.toBeNull();
    expect(query(fixture, 'antivirus-finding')?.textContent).toContain('/srv/x.php');
    expect(query(fixture, 'antivirus-rejected-records')?.textContent).toContain('2 scanner record(s)');
    expect(query(fixture, 'antivirus-scan')?.textContent).toContain('Not reported by the resident scanner');
    expect(query(fixture, 'antivirus-finding-delete')?.querySelector('button')?.className).toContain(
      'btn-outline-danger',
    );

    selection$.next({ type: 'quarantine' });
    quarantine$.next([]);
    fixture.detectChanges();
    expect(query(fixture, 'antivirus-quarantine-empty')).not.toBeNull();

    selection$.next({ type: 'schedule' });
    fixture.detectChanges();
    expect(query(fixture, 'antivirus-schedule')).not.toBeNull();
  });
});
