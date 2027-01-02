import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PAGE_TABS } from '../constants/host-services.tokens';
import type { PageTabSubject } from '../types/page-tab.types';

import { PageTabDirective } from './page-tab.directive';

@Component({
  selector: 'decabill-test-view',
  template: '{{ pageId() }} {{ tabId() }} {{ recordId() }} {{ adminMode() }} {{ subject().name }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestViewComponent {
  readonly pageId = input('');
  readonly tabId = input('');
  readonly recordId = input('');
  readonly adminMode = input(false);
  readonly subject = input<PageTabSubject>({});
}

@Component({
  selector: 'decabill-test-page',
  imports: [PageTabDirective],
  template:
    '<ng-container decabillPageTab pageId="swarms" tabId="applications" [recordId]="recordId()" [adminMode]="true" [subject]="{ name: \'Blue\' }" />',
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
    expect(fixture.nativeElement.textContent).toBe('swarms applications s1 true Blue');
    fixture.componentInstance.recordId.set('s2');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('swarms applications s2 true Blue');
  });
});
