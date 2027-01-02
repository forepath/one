import { Component, input, model, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CODE_EDITOR } from '@forepath/agenstra/frontend/util-contributor-host';

import { showSection } from '../../testing/editor.testing';

import { CodeEditorHostComponent } from './code-editor-host.component';

@Component({ template: '<b>{{ filePath() }}: {{ text() }}</b>{{ isDirty() ? "changed" : "" }}' })
class FakeEditorComponent {
  readonly filePath = input('');
  readonly fileType = input('');
  readonly text = input('');
  readonly isDirty = input(false);
  readonly saving = input(false);
  readonly showSaveActions = input(false);
  readonly showDownload = input(true);
  readonly autosaveCheckId = input('');
  readonly autosaveEnabled = model(false);
  readonly contentChange = output<string>();
  readonly saveRequest = output<void>();
}

describe('CodeEditorHostComponent', () => {
  it('shows the editor of the console and passes everything on', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: CODE_EDITOR, useValue: async () => FakeEditorComponent }],
    });
    const page = await showSection(CodeEditorHostComponent, { filePath: 'a.md', text: 'one' });
    const host = page.fixture.componentInstance;
    const events: unknown[] = [];

    host.contentChange.subscribe((text) => events.push(text));
    host.saveRequest.subscribe(() => events.push('save'));
    expect(page.text).toContain('a.md: one');

    page.fixture.componentRef.setInput('isDirty', true);
    await page.settle();
    expect(page.text).toContain('changed');

    const editor = page.fixture.debugElement.query(
      (element) => element.componentInstance instanceof FakeEditorComponent,
    ).componentInstance as FakeEditorComponent;

    editor.contentChange.emit('two');
    editor.saveRequest.emit();
    editor.autosaveEnabled.set(true);
    expect(events).toEqual(['two', 'save']);
    expect(host.autosaveEnabled()).toBe(true);
    expect([editor.showSaveActions(), editor.showDownload()]).toEqual([true, false]);
  });
});
