import { createEditor, showSection } from '../../testing/editor.testing';

import { CompactionSectionComponent } from './compaction-section.component';

describe('CompactionSectionComponent', () => {
  it('changes when old messages are summarized', async () => {
    const { config } = createEditor();
    const page = await showSection(CompactionSectionComponent);

    await page.enter('Auto compact', true);
    await page.enter('Prune', true);
    await page.enter('Keep tokens', '10');
    await page.enter('Buffer tokens', '20');

    expect(config()).toEqual({ compaction: { auto: true, prune: true, keep: { tokens: 10 }, buffer: 20 } });
    expect(page.isChanged('Keep tokens')).toBe(true);
  });

  it('cannot be changed while it is locked', async () => {
    createEditor({ layer: 'agent', lockedPaths: ['/compaction'] });
    const page = await showSection(CompactionSectionComponent);

    expect([page.field('Prune').disabled, page.field('Keep tokens').disabled]).toEqual([true, true]);
  });
});
