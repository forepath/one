import { mergeNotificationPresenters } from './contributor-labels';
import { createSampleAssistant } from './testing/sample-assistant.testing';

describe('words of contributors', () => {
  const uis = [createSampleAssistant()];

  it('complete the words of the events', () => {
    const merged = mergeNotificationPresenters({ types: {}, sources: { chat: 'Chat' } } as never, uis);

    expect(Object.keys(merged.types)).toEqual(['sample.changed']);
    expect(merged.sources).toEqual({ chat: 'Chat', sample: 'Sample' });
  });
});
