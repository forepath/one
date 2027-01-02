import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SectionPage, showSection } from '../../testing/editor.testing';
import { ConfigurationEditorComponent } from '../configuration-editor/configuration-editor.component';
import { LayerFileEditorComponent } from '../layer-file-editor/layer-file-editor.component';

import { ConfigurationDialogComponent } from './configuration-dialog.component';

@Component({ selector: 'opencode-configuration-editor', template: 'Editor {{ layer() }} {{ presentation() }}' })
class FakeEditorComponent {
  readonly layer = input('');
  readonly clientId = input<string | null>(null);
  readonly agentId = input<string | null>(null);
  readonly presentation = input('');
  readonly editPathFile = output<string>();
}

@Component({ selector: 'opencode-layer-file-editor', template: 'File {{ path() }} {{ scope() }}' })
class FakeFileEditorComponent {
  readonly scope = input('');
  readonly clientId = input<string | null>(null);
  readonly path = input('');
}

describe('ConfigurationDialogComponent', () => {
  let page: SectionPage<ConfigurationDialogComponent>;
  let events: string[];
  const show = async (agentId: string | null): Promise<ConfigurationDialogComponent> => {
    page = await showSection(ConfigurationDialogComponent, { clientId: 'c', agentId });
    const dialog = page.fixture.componentInstance;

    dialog.closed.subscribe(() => events.push('closed'));
    dialog.fileOpened.subscribe((path) => events.push(path));

    return dialog;
  };

  beforeEach(() => {
    events = [];
    TestBed.overrideComponent(ConfigurationDialogComponent, {
      remove: { imports: [ConfigurationEditorComponent, LayerFileEditorComponent] },
      add: { imports: [FakeEditorComponent, FakeFileEditorComponent] },
    });
  });

  it('shows the file of a workspace on top and comes back to the configuration', async () => {
    const dialog = await show(null);

    expect(document.body.textContent).toContain('Workspace agent configuration');
    expect(document.body.textContent).toContain('Editor workspace modal');

    dialog.openFile(' ');
    expect(dialog.fileOpen()).toBe(false);
    dialog.openFile(' ./a.md ');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.settle();
    expect(dialog.filePath()).toBe('./a.md');
    expect([dialog.configurationOpen(), dialog.fileOpen()]).toEqual([false, true]);
    dialog.closeConfiguration();
    expect(events).toEqual([]);

    dialog.closeFile();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect([dialog.configurationOpen(), dialog.fileOpen()]).toEqual([true, false]);
    dialog.closeConfiguration();
    expect(events).toEqual(['closed']);
  });

  it('leaves the files of an environment to the console', async () => {
    const dialog = await show('a');

    expect(document.body.textContent).toContain('Environment agent configuration');
    dialog.openFile('./a.md');

    expect(events).toEqual(['./a.md']);
    expect(dialog.configurationOpen()).toBe(false);
    expect(dialog.fileOpen()).toBe(false);
  });
});
