import { DECABILL_EVENT_TEXTS } from './decabill-event-texts.constants';

describe('DECABILL_EVENT_TEXTS', () => {
  const areas = DECABILL_EVENT_TEXTS.map((texts) => texts());

  it('names and describes every event', () => {
    for (const { label, description } of areas.flatMap((texts) => Object.values(texts))) {
      expect(label.trim()).not.toBe('');
      expect(description.trim()).not.toBe('');
    }
  });

  it('names each event in one area only', () => {
    const types = areas.flatMap((texts) => Object.keys(texts));

    expect(new Set(types).size).toBe(types.length);
    expect(types).toHaveLength(345);
  });
});
