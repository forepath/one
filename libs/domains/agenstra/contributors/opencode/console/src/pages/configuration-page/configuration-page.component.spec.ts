import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { LayerFilesFacade } from '../../state/layer-files/layer-files.facade';
import { createEditor, showSection } from '../../testing/editor.testing';

import { ConfigurationPageComponent } from './configuration-page.component';

describe('ConfigurationPageComponent', () => {
  it('saves and changes to JSON with the buttons of the header', async () => {
    const { facade } = createEditor({ unloaded: true });
    const page = await showSection(ConfigurationPageComponent);

    expect(page.text).toContain('Agent configuration');
    await page.enter('#agentConfigShell', 'zsh');
    page.fixture.componentInstance.editor()?.session.save();
    await page.settle();
    expect(facade.save).toHaveBeenCalledWith(
      { layer: 'global', clientId: null, agentId: null },
      { config: { shell: 'zsh' }, overrides: {}, locks: [] },
    );

    page.element.querySelector('.bi-braces')?.closest('button')?.click();
    await page.settle();
    expect(page.element.querySelector('#agentConfigRawJson')).not.toBeNull();
    expect(page.element.querySelector('.bi-sliders')).not.toBeNull();
  });

  it('opens a file of the configuration', async () => {
    const files = {
      ensureFile: () => of({ path: 'docs', entryKind: 'directory', content: '' }),
      listEntries: async () => [],
    };

    TestBed.configureTestingModule({ providers: [{ provide: LayerFilesFacade, useValue: files }] });
    createEditor({ unloaded: true });
    const { fixture } = await showSection(ConfigurationPageComponent);

    fixture.componentInstance.openFile(' ');
    expect(fixture.componentInstance.fileOpen()).toBe(false);
    fixture.componentInstance.openFile(' docs ');
    fixture.detectChanges();
    expect([fixture.componentInstance.filePath(), fixture.componentInstance.fileOpen()]).toEqual(['docs', true]);
    expect(document.querySelector('opencode-layer-file-editor')).not.toBeNull();

    fixture.componentInstance.closeFile();
    expect(fixture.componentInstance.filePath()).toBeNull();
  });
});
