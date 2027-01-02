import { Component, input, output } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { AgenstraUi } from '@forepath/agenstra/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import { CONTRIBUTOR_UIS } from '../contributor-uis.token';
import { createSampleAssistant } from '../testing/sample-assistant.testing';

import { AssistantConfigurationComponent } from './assistant-configuration.component';

@Component({
  template: `{{ clientId() }}/{{ agentId() }} <button class="open" (click)="fileOpened.emit('a.md')">Open</button
    ><button class="close" (click)="closed.emit()">Close</button>`,
})
class DialogComponent {
  readonly clientId = input('');
  readonly agentId = input<string | null>(null);
  readonly closed = output<void>();
  readonly fileOpened = output<string>();
}

describe('AssistantConfigurationComponent', () => {
  const notify = { error: jest.fn() };
  let events: string[];
  const show = async (uis: AgenstraUi[]): Promise<ComponentFixture<AssistantConfigurationComponent>> => {
    TestBed.configureTestingModule({
      imports: [AssistantConfigurationComponent],
      providers: [
        ContributorInjectorsService,
        { provide: NotifyService, useValue: notify },
        { provide: CONTRIBUTOR_UIS, useValue: uis },
      ],
    });
    const fixture = TestBed.createComponent(AssistantConfigurationComponent);

    fixture.componentRef.setInput('clientId', 'c');
    fixture.componentRef.setInput('agentId', 'a');
    fixture.componentInstance.closed.subscribe(() => events.push('closed'));
    fixture.componentInstance.fileOpened.subscribe((path) => events.push(path));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();

    return fixture;
  };

  beforeEach(() => {
    events = [];
    notify.error.mockReset();
  });

  it('opens the dialog of the assistant and passes on what happens in it', async () => {
    const fixture = await show([createSampleAssistant({ loadDialog: async () => DialogComponent as never })]);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('c/a');
    element.querySelector<HTMLElement>('.open')?.click();
    element.querySelector<HTMLElement>('.close')?.click();
    expect(events).toEqual(['a.md', 'closed']);
  });

  it('closes without an assistant', async () => {
    await show([]);

    expect(events).toEqual(['closed']);
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('says why the dialog did not open', async () => {
    await show([createSampleAssistant()]);

    expect(notify.error).toHaveBeenCalledWith(new Error('No dialog'));
    expect(events).toEqual(['closed']);
  });
});
