import { mergeNotificationPresenters, mergeSettingsLabels } from './contributor-labels';
import { createSampleAssistant } from './testing/sample-assistant.testing';

describe('words of contributors', () => {
  const uis = [createSampleAssistant()];

  it('complete the words of the settings, and the console wins', () => {
    expect(mergeSettingsLabels({ categories: { mail: 'Mail' }, settings: { a: 'A' } } as never, uis)).toEqual({
      categories: { mail: 'Mail', sample: { label: 'Sample settings' } },
      settings: { a: 'A', sampleLimit: { title: 'Limit' } },
    });
    expect(mergeSettingsLabels({ categories: {}, settings: { sampleLimit: 'Own' } } as never, uis).settings).toEqual({
      sampleLimit: 'Own',
    });
  });

  it('complete the words of the events', () => {
    const merged = mergeNotificationPresenters({ types: {}, sources: { chat: 'Chat' } } as never, uis);

    expect(Object.keys(merged.types)).toEqual(['sample.changed']);
    expect(merged.sources).toEqual({ chat: 'Chat', sample: 'Sample' });
  });
});
