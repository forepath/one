import { createEditor, showSection } from '../../testing/editor.testing';

import { WarmingSectionComponent } from './warming-section.component';

describe('WarmingSectionComponent', () => {
  it('changes the prompt and its times', async () => {
    const { config } = createEditor();
    const page = await showSection(WarmingSectionComponent);

    await page.enter('Prompt', 'Hello');
    await page.enter('Interval', '30m');
    await page.enter('Duration', '5m');

    expect(config()).toEqual({ warming: { prompt: 'Hello', interval: '30m', duration: '5m' } });
  });

  it('cannot be changed while it is locked', async () => {
    createEditor({ layer: 'agent', lockedPaths: ['/warming'] });

    expect((await showSection(WarmingSectionComponent)).field('Prompt').disabled).toBe(true);
  });
});
