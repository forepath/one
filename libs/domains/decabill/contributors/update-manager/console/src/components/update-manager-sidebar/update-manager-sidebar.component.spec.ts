import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import {
  clickTestId,
  createUpdateManagerFacade,
  findByTestId,
  OVERVIEW,
  RUN,
} from '../../testing/update-manager.testing';

import { UpdateManagerSidebarComponent } from './update-manager-sidebar.component';

describe('UpdateManagerSidebarComponent', () => {
  let facade: ReturnType<typeof createUpdateManagerFacade>;
  let fixture: ComponentFixture<UpdateManagerSidebarComponent>;

  beforeEach(() => {
    facade = createUpdateManagerFacade();
    TestBed.configureTestingModule({
      imports: [UpdateManagerSidebarComponent],
      providers: [{ provide: UpdateManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(UpdateManagerSidebarComponent);
    fixture.detectChanges();
  });

  it('lists package managers and tasks and opens them', () => {
    const opened = jest.fn();

    fixture.componentInstance.opened.subscribe(opened);
    facade.runs$.next([{ ...RUN, status: 'completed' }]);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'update-manager-group-managers')).not.toBeNull();
    clickTestId(fixture, 'update-manager-row-run');
    expect(opened).toHaveBeenCalledWith({ type: 'run', id: 'run-1' });
  });

  it('counts pending updates at the row end, with a warning for security updates', () => {
    const counter = (): HTMLElement | null => findByTestId(fixture, 'fpc-list-item-count');

    expect(counter()?.textContent?.trim()).toBe('2');
    expect(counter()?.className).toContain('fpc-list-item__count--warning');

    facade.overview$.next({ ...OVERVIEW, managers: [{ ...OVERVIEW.managers[0], securityCount: 0 }] });
    fixture.detectChanges();
    expect(counter()?.textContent?.trim()).toBe('2');
    expect(counter()?.className).not.toContain('fpc-list-item__count--warning');
  });

  it('checks all package managers unless a task runs', () => {
    clickTestId(fixture, 'update-manager-check-all');
    expect(facade.startTask).toHaveBeenCalledWith('refresh:all', { kind: 'refresh' });
    clickTestId(fixture, 'update-manager-refresh');
    expect(facade.refresh).toHaveBeenCalled();

    facade.activeRun$.next(RUN);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'update-manager-check-all')?.querySelector('button')?.disabled).toBe(true);
  });
});
