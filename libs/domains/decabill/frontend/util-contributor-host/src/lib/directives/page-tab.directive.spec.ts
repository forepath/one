import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PAGE_TABS } from '../constants/host-services.tokens';

import { PageTabDirective } from './page-tab.directive';

@Component({
  selector: 'decabill-test-view',
  template: '{{ pageId() }} {{ tabId() }} {{ recordId() }} {{ adminMode() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestViewComponent {
  readonly pageId = input('');
  readonly tabId = input('');
  readonly recordId = input('');
  readonly adminMode = input(false);
}

@Component({
  selector: 'decabill-test-page',
  imports: [PageTabDirective],
  template:
    '<ng-container decabillPageTab pageId="swarms" tabId="applications" [recordId]="recordId()" [adminMode]="true" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPageComponent {
  readonly recordId = signal('s1');
}

describe('PageTabDirective', () => {
  it('shows the tab for the record of the page', () => {
    TestBed.configureTestingModule({
      imports: [TestPageComponent],
      providers: [{ provide: PAGE_TABS, useValue: { list: () => [], view: TestViewComponent } }],
    });

    const fixture = TestBed.createComponent(TestPageComponent);

    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('swarms applications s1 true');
    fixture.componentInstance.recordId.set('s2');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('swarms applications s2 true');
  });
});
