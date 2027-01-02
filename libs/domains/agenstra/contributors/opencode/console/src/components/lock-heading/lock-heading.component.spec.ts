import { Component } from '@angular/core';

import { createEditor, showSection } from '../../testing/editor.testing';

import { LockHeadingComponent } from './lock-heading.component';

@Component({ imports: [LockHeadingComponent], template: '<h3 opencodeLockHeading="/commands">Commands</h3>' })
class HostComponent {}

describe('LockHeadingComponent', () => {
  it('locks the whole list', async () => {
    const { draft } = createEditor();
    const page = await showSection(HostComponent);

    expect(page.text).toContain('Commands');
    await page.press('Lock list for lower layers');
    expect(draft.locks()).toEqual(['/commands']);
    expect(page.buttons('Unlock list for lower layers')[0].getAttribute('aria-pressed')).toBe('true');
  });

  it('cannot change the lock of a level above', async () => {
    createEditor({ layer: 'workspace', lockedPaths: ['/commands'] });
    const page = await showSection(HostComponent);

    expect(page.buttons('Locked by a higher layer')[0].disabled).toBe(true);
  });
});
