import { TestBed } from '@angular/core/testing';

import { SectionPage } from '../../testing/editor.testing';
import type { PathListEntryView } from '../../types/editor.types';

import { ConfigurationPathListComponent } from './configuration-path-list.component';

const entry = (value: string, index: number, more: Partial<PathListEntryView> = {}): PathListEntryView => ({
  value,
  index,
  inherited: false,
  dirty: false,
  deleted: false,
  ...more,
});

describe('ConfigurationPathListComponent', () => {
  let page: SectionPage<ConfigurationPathListComponent>;
  let events: unknown[];

  beforeEach(async () => {
    page = new SectionPage(TestBed.createComponent(ConfigurationPathListComponent));
    events = [];
    const list = page.fixture.componentInstance;

    for (const name of ['add', 'entryChange', 'remove', 'editFile', 'openUrl'] as const) {
      list[name].subscribe((value: unknown) => events.push([name, value]));
    }

    page.fixture.componentRef.setInput('entries', [entry('./a.md', 0), entry('https://b.example', 1)]);
    await page.settle();
  });

  it('adds, changes and removes entries', async () => {
    await page.enter('#agentConfigPathListDraft', ' ./c ');
    await page.press('Add');
    await page.press('Edit', 0);
    await page.enter('[aria-label="Path"]', './z');
    await page.press('Remove', 1);

    expect(events).toEqual([
      ['add', './c'],
      ['entryChange', { index: 0, value: './z' }],
      ['remove', 1],
    ]);
  });

  it('opens files and addresses', async () => {
    await page.press('Open');
    await page.press('Open URL');

    expect(events).toEqual([
      ['editFile', './a.md'],
      ['openUrl', 'https://b.example'],
    ]);
  });

  it('only shows inherited and removed entries', async () => {
    page.fixture.componentRef.setInput('entries', [
      entry('./above', -1, { inherited: true }),
      entry('./gone', 0, { deleted: true }),
    ]);
    await page.settle();

    expect(page.text).toContain('Inherited');
    expect(page.text).toContain('Removed');
    expect(page.buttons('Remove').every(({ disabled }) => disabled)).toBe(true);
  });
});
