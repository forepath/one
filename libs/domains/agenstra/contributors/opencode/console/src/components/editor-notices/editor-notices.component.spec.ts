import { TestBed } from '@angular/core/testing';

import { createEditor, showSection } from '../../testing/editor.testing';
import { EditorSessionStore } from '../configuration-editor/editor-session.store';

import { EditorNoticesComponent } from './editor-notices.component';

describe('EditorNoticesComponent', () => {
  it('shows nothing without a reason', async () => {
    createEditor();

    expect((await showSection(EditorNoticesComponent)).text.trim()).toBe('');
  });

  it('shows errors, locks and inherited entries', async () => {
    const { draft } = createEditor({
      layer: 'workspace',
      lockedPaths: ['/shell'],
      inheritedAdditive: [{ path: '/commands', keys: ['a'] }],
    });

    draft.error.set('Broken');
    const page = await showSection(EditorNoticesComponent);

    expect(page.text).toContain('Broken');
    expect(page.text).toContain('locked by a higher layer');
    expect(page.text).toContain('Inherited additive entries');
    expect(page.buttons('Switch to raw JSON')).toHaveLength(0);
  });

  it('offers the JSON in a dialog, which has no header for it', async () => {
    createEditor({ presentation: 'modal' });
    const page = await showSection(EditorNoticesComponent);

    await page.press('Switch to raw JSON');

    expect(TestBed.inject(EditorSessionStore).mode()).toBe('raw');
    expect(page.buttons('Switch to structured editor')).toHaveLength(1);
  });
});
