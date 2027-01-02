import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import { showSection } from '../../testing/editor.testing';
import { CodeEditorHostComponent } from '../code-editor-host/code-editor-host.component';

import { LayerFileEditorComponent } from './layer-file-editor.component';

@Component({ selector: 'opencode-code-editor-host', template: '{{ filePath() }}={{ text() }}' })
class FakeCodeEditorComponent {
  readonly filePath = input('');
  readonly text = input('');
  readonly isDirty = input(false);
  readonly saving = input(false);
  readonly autosaveEnabled = input(false);
}

describe('LayerFileEditorComponent', () => {
  const show = (ensured: object) => {
    const files = {
      ensureFile: jest.fn(() => of(ensured)),
      findFile: jest.fn(() => of({ path: 'docs/b.md', content: 'second' })),
      listEntries: jest.fn(async () => [{ name: 'b.md', path: 'docs/b.md', entryKind: 'file' }]),
    };

    TestBed.configureTestingModule({ providers: [{ provide: LayerFilesFacade, useValue: files }] });
    TestBed.overrideComponent(LayerFileEditorComponent, {
      remove: { imports: [CodeEditorHostComponent] },
      add: { imports: [FakeCodeEditorComponent] },
    });

    return showSection(LayerFileEditorComponent, { scope: 'global', path: 'docs/a.md' });
  };

  it('shows the wanted file and opens another one of the tree', async () => {
    const page = await show({ path: 'docs/a.md', entryKind: 'file', content: 'first' });

    expect(page.text).toContain('docs/a.md=first');
    page.element.querySelector<HTMLElement>('[data-node-id="docs/b.md"]')?.click();
    await page.settle();

    expect(page.text).toContain('docs/b.md=second');
  });

  it('asks to choose a file of a directory', async () => {
    const page = await show({ path: 'docs', entryKind: 'directory', content: '' });

    expect(page.text).toContain('Select a file or create one in this folder');
  });
});
