import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TURNOVER_CHART } from '../constants/profile-fields.tokens';

import { TurnoverChartDirective } from './turnover-chart.directive';

@Component({
  selector: 'decabill-test-part',
  template: '<button type="button">{{ partner() }} {{ partnerId() }} {{ reloadToken() }}</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPartComponent {
  readonly partner = input<unknown>();
  readonly partnerId = input<unknown>();
  readonly reloadToken = input<unknown>();
}

@Component({
  selector: 'decabill-test-page',
  imports: [TurnoverChartDirective],
  template: `<ng-container decabillTurnoverChart [partner]="'customer'" [partnerId]="'u1'" [reloadToken]="2" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {}

describe('TurnoverChartDirective', () => {
  it('shows the part of the console', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: TURNOVER_CHART, useValue: TestPartComponent }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();

    const part = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    expect(part.textContent?.trim()).toBe('customer u1 2');
  });
});
