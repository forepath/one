import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SectionPage } from '../../testing/editor.testing';
import type { ConfigMapEntryView } from '../../types/editor.types';

import { ConfigurationMapListComponent } from './configuration-map-list.component';

const entry = (key: string, more: Partial<ConfigMapEntryView> = {}): ConfigMapEntryView => ({
  key,
  summary: `About ${key}`,
  inherited: false,
  dirty: false,
  deleted: false,
  ...more,
});

@Component({
  imports: [ConfigurationMapListComponent],
  template: `
    <opencode-configuration-map-list
      [entries]="entries()"
      [entryTemplate]="editor"
      [leadingActionsTemplate]="actions"
      [disabled]="disabled()"
      emptyLabel="Nothing"
      (add)="events.push('+' + $event)"
      (remove)="events.push('-' + $event)"
    />
    <ng-template #editor let-key>Editor of {{ key }}</ng-template>
    <ng-template #actions let-key
      ><em>{{ key }}!</em></ng-template
    >
  `,
})
class HostComponent {
  readonly entries = signal<ConfigMapEntryView[]>([]);
  readonly disabled = signal(false);
  readonly events: string[] = [];
}

describe('ConfigurationMapListComponent', () => {
  let page: SectionPage<HostComponent>;
  let host: HostComponent;

  beforeEach(async () => {
    page = new SectionPage(TestBed.createComponent(HostComponent));
    host = page.fixture.componentInstance;
    await page.settle();
  });

  it('adds an entry and opens it', async () => {
    expect(page.text).toContain('Nothing');
    await page.enter('#agentConfigMapListNewKey', ' new ');
    await page.press('Add');
    host.entries.set([entry('new')]);
    await page.settle();

    expect(host.events).toEqual(['+new']);
    expect(page.text).toContain('Editor of new');
    expect(page.element.querySelector('em')?.textContent).toBe('new!');

    await page.press('Edit');
    expect(page.text).not.toContain('Editor of new');
  });

  it('removes only own entries that are still there', async () => {
    host.entries.set([
      entry('own', { badges: [{ label: 'Failed', color: 'danger' }] }),
      entry('above', { inherited: true }),
      entry('gone', { deleted: true }),
    ]);
    await page.settle();

    expect(page.buttons('Remove').map(({ disabled }) => disabled)).toEqual([false, true, true]);
    expect(page.buttons('Edit').map(({ disabled }) => disabled)).toEqual([false, false, true]);

    for (const text of ['Failed', 'Inherited', 'Removed', 'About own']) expect(page.text).toContain(text);

    await page.press('Remove');
    expect(host.events).toEqual(['-own']);
  });

  it('cannot be changed while it is locked', async () => {
    host.entries.set([entry('own')]);
    host.disabled.set(true);
    await page.settle();

    expect(page.element.querySelector('#agentConfigMapListNewKey')).toBeNull();
    expect(page.buttons('Remove')[0].disabled).toBe(true);
  });
});
