import '@angular/localize/init';

import { AGENSTRA_EVENT_TEXTS } from './agenstra-event-texts.constants';

describe('AGENSTRA_EVENT_TEXTS', () => {
  const areas = AGENSTRA_EVENT_TEXTS.map((texts) => texts());

  it('names and describes every event', () => {
    for (const { label, description } of areas.flatMap((texts) => Object.values(texts))) {
      expect(label.trim()).not.toBe('');
      expect(description.trim()).not.toBe('');
    }
  });

  it('names each event in one area only', () => {
    const types = areas.flatMap((texts) => Object.keys(texts));

    expect(new Set(types).size).toBe(types.length);
    expect(types).toHaveLength(83);
  });
});
