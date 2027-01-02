import { Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { type FpcPeriod, FpcStatisticsLaneComponent } from './statistics-lane.component';

@Component({
  selector: 'fpc-statistics-lane-host',
  standalone: true,
  imports: [FpcStatisticsLaneComponent],
  template: `<fpc-statistics-lane
    title="Statistics"
    scope="This year"
    [(filtersOpen)]="open"
    [period]="period()"
    [activeCount]="1"
    [error]="error()"
    (periodChange)="change($event)"
    (cleared)="cleared()"
  >
    <span fpcStatisticsFilters>Status</span>
    <p fpcStatisticsNotice>Without USD</p>
    <section>Turnover</section>
  </fpc-statistics-lane>`,
})
class HostComponent {
  readonly open = signal(false);
  readonly period = signal<FpcPeriod | null>({ from: '2027-01-01', to: '' });
  readonly error = signal<string | null>(null);
  readonly change = jest.fn();
  readonly cleared = jest.fn();
}

describe('FpcStatisticsLaneComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const host = (): HTMLElement => fixture.nativeElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('shows title, scope, remarks and panels', () => {
    expect(host().querySelector('fpc-lane-header')?.textContent).toContain('Statistics');
    expect(host().querySelector('fpc-list-toolbar')?.textContent).toContain('This year');
    expect(host().querySelector('fpc-panel-grid')?.textContent).toContain('Turnover');
    expect(host().textContent).toContain('Without USD');
  });

  it('reports the changed end of the period and a reset', async () => {
    host().querySelector<HTMLElement>('[data-testid="fpc-list-toolbar-toggle"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host().querySelector('[fpcStatisticsFilters]')).not.toBeNull();

    const fields = host().querySelectorAll<HTMLInputElement>('input[type="date"]');

    expect(fields[0].value).toBe('2027-01-01');
    fields[1].value = '2027-01-31';
    fields[1].dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.change).toHaveBeenCalledWith({ to: '2027-01-31' });

    host().querySelector<HTMLElement>('[data-testid="fpc-list-toolbar-clear"]')!.click();
    expect(fixture.componentInstance.cleared).toHaveBeenCalled();
  });

  it('works without a period and shows errors', () => {
    fixture.componentInstance.open.set(true);
    fixture.componentInstance.period.set(null);
    fixture.componentInstance.error.set('Not available');
    fixture.detectChanges();

    expect(host().querySelector('input[type="date"]')).toBeNull();
    expect(host().querySelector('fpc-alert')?.textContent).toContain('Not available');
  });
});
