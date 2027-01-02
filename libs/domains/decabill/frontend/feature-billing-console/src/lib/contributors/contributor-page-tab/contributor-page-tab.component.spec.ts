import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import { CONTRIBUTOR_PAGE_TABS } from '../contributor-ui.types';

import { ContributorPageTabComponent } from './contributor-page-tab.component';

@Component({
  selector: 'framework-sample-tab',
  template: '{{ recordId() }} {{ adminMode() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SampleTabComponent {
  readonly recordId = input.required<string>();
  readonly adminMode = input(false);
}

describe('ContributorPageTabComponent', () => {
  async function show(tabId: string): Promise<string> {
    TestBed.configureTestingModule({
      imports: [ContributorPageTabComponent],
      providers: [
        ContributorInjectorsService,
        {
          provide: CONTRIBUTOR_PAGE_TABS,
          useValue: {
            swarms: [
              { id: 'ready', label: 'Ready', component: SampleTabComponent },
              {
                id: 'library',
                label: 'Library',
                lazy: { ui: { key: 'sample' }, load: async () => SampleTabComponent },
              },
            ],
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(ContributorPageTabComponent);

    for (const [name, value] of Object.entries({ pageId: 'swarms', tabId, recordId: 's1', adminMode: true })) {
      fixture.componentRef.setInput(name, value);
    }

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    return fixture.nativeElement.textContent.trim();
  }

  it('shows tabs of the console and of libraries for the record of the page', async () => {
    expect(await show('ready')).toBe('s1 true');
    TestBed.resetTestingModule();
    expect(await show('library')).toBe('s1 true');
  });

  it('shows nothing for a tab that is gone', async () => {
    expect(await show('missing')).toBe('');
  });
});
