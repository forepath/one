import { Component, EnvironmentInjector, inject, InjectionToken, input } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import type { LazyServiceTab } from '../../contributors/contributor-ui.types';

import { ContributorTabComponent } from './contributor-tab.component';

const STATE = new InjectionToken<string>('STATE');

@Component({ selector: 'framework-sample-tab', template: '{{ state }} {{ itemId() }}' })
class SampleTabComponent {
  readonly state = inject(STATE);
  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);
}

describe('ContributorTabComponent', () => {
  let fixture: ComponentFixture<ContributorTabComponent>;
  let load: jest.Mock;
  const element = (): HTMLElement => fixture.nativeElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(() => {
    load = jest.fn().mockResolvedValue(SampleTabComponent);
    TestBed.configureTestingModule({
      imports: [ContributorTabComponent],
      providers: [
        { provide: STATE, useValue: 'loaded' },
        {
          provide: ContributorInjectorsService,
          useFactory: () => {
            const injector = inject(EnvironmentInjector);

            return { load: async () => injector };
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ContributorTabComponent);
  });

  const open = (tab: LazyServiceTab): void => {
    fixture.componentRef.setInput('tab', tab);
    fixture.componentRef.setInput('tabInputs', { subscriptionId: 'sub', itemId: 'item', adminMode: false });
    fixture.detectChanges();
  };

  it('shows a placeholder, then the tab with its state and inputs', async () => {
    open({ ui: { key: 'sample' }, load });
    expect(element().querySelector('fpc-empty-state')).not.toBeNull();

    await settle();
    expect(element().querySelector('framework-sample-tab')?.textContent).toBe('loaded item');
  });

  it('can be tried again when loading fails', async () => {
    load.mockRejectedValueOnce(new Error('offline'));
    open({ ui: { key: 'sample' }, load });
    await settle();
    expect(element().textContent).toContain('This tab could not be loaded.');

    element().querySelector('button')?.click();
    await settle();
    expect(element().querySelector('framework-sample-tab')).not.toBeNull();
  });

  it('ignores a tab that finishes loading after another one was opened', async () => {
    let finish: (component: typeof SampleTabComponent) => void = () => undefined;

    open({ ui: { key: 'slow' }, load: () => new Promise((resolve) => (finish = resolve)) });
    open({ ui: { key: 'sample' }, load });
    await settle();

    const shown = fixture.componentInstance.loaded();

    finish(SampleTabComponent);
    await settle();
    expect(fixture.componentInstance.loaded()).toBe(shown);
  });
});
